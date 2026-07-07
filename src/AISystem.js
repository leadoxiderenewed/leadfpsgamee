import * as THREE from 'three';
import * as CANNON from 'cannon-es';

class AIController {
    constructor(id, position, system) {
        this.id = id;
        this.system = system;
        this.game = system.game;

        this.health = 100;
        this.state = 'patrol'; // patrol, chase, attack, cover
        this.target = null;
        this.lastFireTime = 0;
        this.fireRate = 0.5; // Seconds between shots

        // Create Mesh
        const geo = new THREE.CylinderGeometry(0.5, 0.5, 1.8, 16);
        const mat = new THREE.MeshStandardMaterial({ color: 0xff0000 });
        this.mesh = new THREE.Mesh(geo, mat);
        this.mesh.castShadow = true;
        this.mesh.receiveShadow = true;

        // Add head to identify direction
        const headGeo = new THREE.BoxGeometry(0.6, 0.4, 0.5);
        const headMat = new THREE.MeshStandardMaterial({ color: 0x880000 });
        const head = new THREE.Mesh(headGeo, headMat);
        head.position.set(0, 0.7, 0.25);
        this.mesh.add(head);

        // Mark for raycasting
        this.mesh.userData = { isAI: true, id: this.id };

        // Start position
        this.mesh.position.copy(position);
        this.game.environment.scene.add(this.mesh);

        // Create Physics Body (Kinematic or Dynamic)
        // For simplicity in P2P sync, AI will be kinematic and handled by Host
        const shape = new CANNON.Cylinder(0.5, 0.5, 1.8, 16);
        this.body = new CANNON.Body({
            mass: 50,
            type: CANNON.Body.KINEMATIC,
            position: new CANNON.Vec3(position.x, position.y, position.z)
        });
        this.body.addShape(shape);
        this.game.environment.world.addBody(this.body);
    }

    takeDamage(amount) {
        this.health -= amount;
        console.log(`AI ${this.id} took ${amount} damage, HP: ${this.health}`);
        if (this.health <= 0) {
            this.die();
        } else {
            // Flinch or seek cover
            this.state = 'cover';
        }
    }

    die() {
        this.system.removeAi(this.id);
    }

    update(dt) {
        // AI Logic is only run on Host
        if (!this.game.network.isHost) return;

        // Find closest player
        this.findTarget();

        if (this.target) {
            const dist = this.mesh.position.distanceTo(this.target.position);

            // Look at target
            this.mesh.lookAt(new THREE.Vector3(this.target.position.x, this.mesh.position.y, this.target.position.z));

            if (dist > 15) {
                this.state = 'chase';
            } else if (dist < 5) {
                this.state = 'retreat';
            } else {
                this.state = 'attack';
            }

            // Move based on state
            const speed = 3;
            const dir = new THREE.Vector3().subVectors(this.target.position, this.mesh.position).normalize();
            dir.y = 0;

            if (this.state === 'chase') {
                this.body.velocity.set(dir.x * speed, 0, dir.z * speed);
            } else if (this.state === 'retreat') {
                this.body.velocity.set(-dir.x * speed, 0, -dir.z * speed);
            } else {
                this.body.velocity.set(0, 0, 0); // Stop and shoot
                this.shoot();
            }
        } else {
            this.state = 'patrol';
            this.body.velocity.set(0, 0, 0);
        }

        // Sync Mesh to Body
        this.mesh.position.copy(this.body.position);
    }

    findTarget() {
        let closestDist = Infinity;
        let targetPos = null;

        // Check local player
        if (this.game.player) {
            const d = this.mesh.position.distanceTo(this.game.player.camera.position);
            if (d < closestDist) {
                closestDist = d;
                targetPos = this.game.player.camera.position;
            }
        }

        // Check remote players
        for (let id in this.game.remotePlayers) {
            const rp = this.game.remotePlayers[id];
            const d = this.mesh.position.distanceTo(rp.mesh.position);
            if (d < closestDist) {
                closestDist = d;
                targetPos = rp.mesh.position;
            }
        }

        this.target = targetPos ? { position: targetPos } : null;
    }

    shoot() {
        const time = this.game.clock.getElapsedTime();
        if (time - this.lastFireTime > this.fireRate) {
            this.lastFireTime = time;

            const origin = this.mesh.position.clone().add(new THREE.Vector3(0, 0.5, 0));
            const targetDir = new THREE.Vector3().subVectors(this.target.position, origin).normalize();

            // Add inaccuracy
            targetDir.x += (Math.random() - 0.5) * 0.1;
            targetDir.y += (Math.random() - 0.5) * 0.1;
            targetDir.z += (Math.random() - 0.5) * 0.1;
            targetDir.normalize();

            // Visual Muzzle Flash
            this.game.weaponSystem.createMuzzleFlash(origin.clone().add(targetDir.clone().multiplyScalar(0.8)), targetDir);

            // Raycast for damage
            const raycaster = new THREE.Raycaster(origin, targetDir, 0, 100);

            // Objects to check: Environment + Local Player (Host handles own damage)
            // Note: In P2P, hit detection on clients usually feels better if done client-side,
            // but for simplicity, Host AI hurts Host player directly, and sends events for Remote players.

            // Simplification: Just calculate distance and apply damage randomly based on hit chance
            const hitChance = 0.3;
            if (Math.random() < hitChance) {
                if (this.target.position === this.game.player?.camera?.position) {
                    this.game.player.takeDamage(10);
                } else {
                    // Send damage event to specific remote player
                    // Needs mapping target to peerId, omitted for brevity, broadcasting global hurt
                }
            }
        }
    }
}

export class AISystem {
    constructor(game) {
        this.game = game;
        this.enemies = {}; // id -> AIController
        this.aiCounter = 0;
        this.lastSyncTime = 0;
        this.syncRate = 1 / 10; // 10 updates per second
    }

    init() {
        // Ready
    }

    spawnEnemy(position) {
        const id = 'ai_' + this.aiCounter++;
        this.enemies[id] = new AIController(id, position, this);
        console.log("Spawned AI:", id);
    }

    spawnWave(level) {
        const count = 3 + level;
        for (let i = 0; i < count; i++) {
            const pos = new THREE.Vector3(
                (Math.random() - 0.5) * 40,
                5,
                (Math.random() - 0.5) * 40 - 20 // Spawn ahead
            );
            this.spawnEnemy(pos);
        }
    }

    removeAi(id) {
        if (this.enemies[id]) {
            this.game.environment.scene.remove(this.enemies[id].mesh);
            this.game.environment.world.removeBody(this.enemies[id].body);
            delete this.enemies[id];
        }
    }

    getAiById(id) {
        return this.enemies[id];
    }

    getAiMeshes() {
        return Object.values(this.enemies).map(ai => ai.mesh);
    }

    update(dt) {
        // If Host, update AI logic and sync
        if (this.game.network.isHost) {
            for (let id in this.enemies) {
                this.enemies[id].update(dt);
            }

            this.lastSyncTime += dt;
            if (this.lastSyncTime >= this.syncRate) {
                this.lastSyncTime = 0;
                this.syncToClients();
            }
        }
    }

    syncToClients() {
        const state = {};
        for (let id in this.enemies) {
            const ai = this.enemies[id];
            state[id] = {
                position: { x: ai.mesh.position.x, y: ai.mesh.position.y, z: ai.mesh.position.z },
                rotation: { y: ai.mesh.rotation.y },
                health: ai.health
            };
        }

        this.game.network.broadcast({
            type: 'ai_update',
            state: state
        });
    }

    syncState(state) {
        // Called on Clients to update AI positions from Host
        for (let id in state) {
            if (!this.enemies[id]) {
                // Spawn visually on client
                const pos = new THREE.Vector3(state[id].position.x, state[id].position.y, state[id].position.z);
                this.enemies[id] = new AIController(id, pos, this);
            }

            const ai = this.enemies[id];
            ai.mesh.position.set(state[id].position.x, state[id].position.y, state[id].position.z);
            ai.mesh.rotation.y = state[id].rotation.y;
            ai.health = state[id].health;

            // Update physical body position so it doesn't fall (kinematic)
            ai.body.position.copy(ai.mesh.position);
        }

        // Remove dead AI
        for (let id in this.enemies) {
            if (!state[id]) {
                this.removeAi(id);
            }
        }
    }
}