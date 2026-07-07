import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class Player {
    constructor(game) {
        this.game = game;
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);

        // Physics Body
        this.radius = 0.5;
        this.height = 1.8;
        const shape = new CANNON.Cylinder(this.radius, this.radius, this.height, 16);
        this.body = new CANNON.Body({
            mass: 80,
            material: this.game.environment.physicsMaterial,
            fixedRotation: true
        });
        this.body.addShape(shape);
        this.body.position.set(0, 5, 0); // Start position
        this.game.environment.world.addBody(this.body);

        // Input state
        this.keys = { w: false, a: false, s: false, d: false, space: false, shift: false, ctrl: false };
        this.mouse = { buttons: { left: false, right: false } };

        // Movement params
        this.speed = 5;
        this.sprintSpeed = 8;
        this.crouchSpeed = 2.5;
        this.jumpForce = 7;
        this.canJump = false;

        // Look params
        this.pitch = 0;
        this.yaw = 0;
        this.lookSensitivity = 0.002;

        // Player state
        this.health = 100;
        this.maxHealth = 100;
        this.isCrouching = false;
        this.isSliding = false;
        this.loadout = null;

        // Setup View Model (Hands/Weapon)
        this.setupViewModel();

        this.setupInputs();

        // Network Sync Timer
        this.lastSyncTime = 0;
        this.syncRate = 1 / 20; // 20 times a second
    }

    init(loadout) {
        this.loadout = loadout;
        this.game.weaponSystem.equipPrimary(loadout.primary);
        if(this.game.ui) this.game.ui.updateHealth(this.health);
    }

    setupViewModel() {
        this.viewModel = new THREE.Group();
        this.camera.add(this.viewModel);
        this.game.environment.scene.add(this.camera);

        // Placeholder Weapon Mesh
        const wGeo = new THREE.BoxGeometry(0.1, 0.1, 0.5);
        const wMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
        this.weaponMesh = new THREE.Mesh(wGeo, wMat);
        this.weaponMesh.position.set(0.3, -0.3, -0.5);
        this.weaponMesh.castShadow = true;
        this.viewModel.add(this.weaponMesh);
    }

    setupInputs() {
        document.addEventListener('keydown', (e) => {
            const k = e.key.toLowerCase();
            if (k === 'w') this.keys.w = true;
            if (k === 'a') this.keys.a = true;
            if (k === 's') this.keys.s = true;
            if (k === 'd') this.keys.d = true;
            if (k === ' ') { this.keys.space = true; this.jump(); }
            if (e.key === 'Shift') this.keys.shift = true;
            if (e.key === 'Control') { this.keys.ctrl = true; this.crouch(true); }
            if (k === 'r') this.game.weaponSystem.reload();
        });

        document.addEventListener('keyup', (e) => {
            const k = e.key.toLowerCase();
            if (k === 'w') this.keys.w = false;
            if (k === 'a') this.keys.a = false;
            if (k === 's') this.keys.s = false;
            if (k === 'd') this.keys.d = false;
            if (k === ' ') this.keys.space = false;
            if (e.key === 'Shift') this.keys.shift = false;
            if (e.key === 'Control') { this.keys.ctrl = false; this.crouch(false); }
        });

        document.addEventListener('mousemove', (e) => {
            if (document.pointerLockElement === document.body) {
                this.yaw -= e.movementX * this.lookSensitivity;
                this.pitch -= e.movementY * this.lookSensitivity;

                // Clamp pitch
                this.pitch = Math.max(-Math.PI/2 + 0.1, Math.min(Math.PI/2 - 0.1, this.pitch));
            }
        });

        document.addEventListener('mousedown', (e) => {
            if (document.pointerLockElement !== document.body) {
                // If in combat, try to lock
                if (this.game.state === 'combat') {
                    document.body.requestPointerLock();
                }
            } else {
                if (e.button === 0) {
                    this.mouse.buttons.left = true;
                    this.game.weaponSystem.startFiring();
                }
                if (e.button === 2) {
                    this.mouse.buttons.right = true;
                    this.game.weaponSystem.aimDownSights(true);
                }
            }
        });

        document.addEventListener('mouseup', (e) => {
            if (e.button === 0) {
                this.mouse.buttons.left = false;
                this.game.weaponSystem.stopFiring();
            }
            if (e.button === 2) {
                this.mouse.buttons.right = false;
                this.game.weaponSystem.aimDownSights(false);
            }
        });
    }

    jump() {
        if (this.canJump && !this.isCrouching) {
            this.body.velocity.y = this.jumpForce;
            this.canJump = false;
        }
    }

    crouch(isCrouching) {
        this.isCrouching = isCrouching;
        // In a real engine we'd resize the collision hull here.
        // For simplicity, we just lower the camera
    }

    takeDamage(amount) {
        this.health -= amount;
        if(this.game.ui) {
            this.game.ui.updateHealth(this.health);
            this.game.ui.showDamageEffect();
        }
        if (this.health <= 0) {
            this.die();
        }
    }

    die() {
        console.log("Player died");
        // Handle respawn or game over
    }

    update(dt) {
        // Ground check
        const start = new CANNON.Vec3(this.body.position.x, this.body.position.y - this.height/2 + 0.1, this.body.position.z);
        const end = new CANNON.Vec3(this.body.position.x, this.body.position.y - this.height/2 - 0.2, this.body.position.z);

        let groundContact = false;
        const result = new CANNON.RaycastResult();
        this.game.environment.world.raycastClosest(start, end, { skipBackfaces: true }, result);
        if (result.hasHit) groundContact = true;

        this.canJump = groundContact;

        // Calculate Movement Velocity based on Yaw
        let currentSpeed = this.isCrouching ? this.crouchSpeed : (this.keys.shift ? this.sprintSpeed : this.speed);

        const direction = new THREE.Vector3(0, 0, 0);
        if (this.keys.w) direction.z -= 1;
        if (this.keys.s) direction.z += 1;
        if (this.keys.a) direction.x -= 1;
        if (this.keys.d) direction.x += 1;

        direction.normalize();
        direction.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);

        // Apply to Physics Body (keeping y velocity)
        this.body.velocity.x = direction.x * currentSpeed;
        this.body.velocity.z = direction.z * currentSpeed;

        // Apply weapon sway and bobbing
        const isMoving = direction.lengthSq() > 0;
        if (isMoving && groundContact) {
            const bobSpeed = this.keys.shift ? 15 : 10;
            const bobAmount = this.keys.shift ? 0.05 : 0.02;
            this.viewModel.position.y = Math.sin(this.game.clock.getElapsedTime() * bobSpeed) * bobAmount;
            this.viewModel.position.x = Math.cos(this.game.clock.getElapsedTime() * bobSpeed * 0.5) * bobAmount;
        } else {
            // Return to rest
            this.viewModel.position.lerp(new THREE.Vector3(0,0,0), 0.1);
        }

        // Update Camera Position and Rotation
        const camHeight = this.isCrouching ? (this.height/2) - 0.4 : (this.height/2) - 0.1;
        this.camera.position.set(
            this.body.position.x,
            this.body.position.y + camHeight,
            this.body.position.z
        );

        // Apply pitch and yaw
        const euler = new THREE.Euler(0,0,0, 'YXZ');
        euler.x = this.pitch;
        euler.y = this.yaw;
        this.camera.quaternion.setFromEuler(euler);

        // Network Sync
        this.syncNetwork(dt);
    }

    syncNetwork(dt) {
        this.lastSyncTime += dt;
        if (this.lastSyncTime >= this.syncRate) {
            this.lastSyncTime = 0;

            const state = {
                position: { x: this.body.position.x, y: this.body.position.y, z: this.body.position.z },
                rotation: { x: this.pitch, y: this.yaw },
                isShooting: this.mouse.buttons.left,
                health: this.health
            };

            this.game.network.sendToHost({
                type: 'player_update',
                state: state
            });

            // If we are host, we broadcast our own state as well
            if (this.game.network.isHost) {
                 this.game.network.broadcast({
                     type: 'player_update_remote',
                     peerId: this.game.network.myId,
                     state: state
                 });
            }
        }
    }
}