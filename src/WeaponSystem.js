import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class WeaponSystem {
    constructor(game) {
        this.game = game;

        this.weapons = {
            ar: {
                name: "Assault Rifle",
                damage: 25,
                fireRate: 0.1, // seconds between shots
                magSize: 30,
                reloadTime: 2.0,
                recoil: { x: 0.02, y: 0.01 }, // pitch, yaw recoil per shot
                spread: 0.01,
                isAutomatic: true,
                range: 100
            },
            smg: {
                name: "SMG",
                damage: 18,
                fireRate: 0.06,
                magSize: 40,
                reloadTime: 1.5,
                recoil: { x: 0.015, y: 0.015 },
                spread: 0.03,
                isAutomatic: true,
                range: 50
            },
            shotgun: {
                name: "Shotgun",
                damage: 15, // per pellet
                pellets: 8,
                fireRate: 0.8,
                magSize: 8,
                reloadTime: 3.0,
                recoil: { x: 0.1, y: 0.05 },
                spread: 0.1,
                isAutomatic: false,
                range: 20
            },
            sniper: {
                name: "Sniper Rifle",
                damage: 100,
                fireRate: 1.5,
                magSize: 5,
                reloadTime: 3.0,
                recoil: { x: 0.15, y: 0.02 },
                spread: 0.001,
                isAutomatic: false,
                range: 500
            }
        };

        this.currentWeapon = null;
        this.ammo = 0;
        this.reserveAmmo = 90;

        this.isFiring = false;
        this.lastFireTime = 0;
        this.isReloading = false;
        this.isAiming = false;

        this.projectiles = [];
        this.muzzleFlashes = [];
    }

    equipPrimary(weaponId) {
        this.currentWeapon = this.weapons[weaponId] || this.weapons.ar;
        this.ammo = this.currentWeapon.magSize;
        this.reserveAmmo = this.currentWeapon.magSize * 3;

        if (this.game.ui) {
            this.game.ui.updateWeaponInfo(this.currentWeapon.name, this.ammo, this.reserveAmmo);
        }
    }

    startFiring() {
        if (!this.currentWeapon || this.isReloading) return;
        this.isFiring = true;

        // Single fire logic for non-automatic
        if (!this.currentWeapon.isAutomatic) {
            this.fire();
            this.isFiring = false; // Need to click again
        }
    }

    stopFiring() {
        this.isFiring = false;
    }

    aimDownSights(isAiming) {
        this.isAiming = isAiming;
        if(this.game.player) {
            // Adjust camera FOV and weapon position
            const targetFov = isAiming ? 45 : 75;
            this.game.player.camera.fov = targetFov;
            this.game.player.camera.updateProjectionMatrix();

            if (isAiming) {
                this.game.player.weaponMesh.position.lerp(new THREE.Vector3(0, -0.2, -0.4), 0.5);
            } else {
                this.game.player.weaponMesh.position.lerp(new THREE.Vector3(0.3, -0.3, -0.5), 0.5);
            }
        }
    }

    reload() {
        if (this.isReloading || this.ammo === this.currentWeapon.magSize || this.reserveAmmo <= 0) return;

        this.isReloading = true;
        console.log("Reloading...");

        // Weapon reload animation (simple rotation for now)
        if(this.game.player) {
            const startRot = this.game.player.weaponMesh.rotation.clone();
            this.game.player.weaponMesh.rotation.x -= Math.PI/4;

            setTimeout(() => {
                const needed = this.currentWeapon.magSize - this.ammo;
                const taking = Math.min(needed, this.reserveAmmo);
                this.ammo += taking;
                this.reserveAmmo -= taking;
                this.isReloading = false;

                this.game.player.weaponMesh.rotation.copy(startRot);

                if (this.game.ui) {
                    this.game.ui.updateWeaponInfo(this.currentWeapon.name, this.ammo, this.reserveAmmo);
                }
            }, this.currentWeapon.reloadTime * 1000);
        }
    }

    fire() {
        const time = this.game.clock.getElapsedTime();
        if (time - this.lastFireTime < this.currentWeapon.fireRate) return;
        if (this.ammo <= 0) {
            this.reload();
            return;
        }

        this.lastFireTime = time;
        this.ammo--;

        if (this.game.ui) {
            this.game.ui.updateWeaponInfo(this.currentWeapon.name, this.ammo, this.reserveAmmo);
        }

        const origin = new THREE.Vector3();
        this.game.player.camera.getWorldPosition(origin);

        const direction = new THREE.Vector3();
        this.game.player.camera.getWorldDirection(direction);

        // Apply Recoil visually
        this.applyRecoil();

        // Create Muzzle Flash
        const flashPos = origin.clone().add(direction.clone().multiplyScalar(0.8));
        this.createMuzzleFlash(flashPos, direction);

        // Handle Shotgun pellets or single bullet
        const pellets = this.currentWeapon.pellets || 1;
        for(let i=0; i<pellets; i++) {
            this.shootProjectile(origin, direction);
        }
    }

    applyRecoil() {
        const recoilX = this.currentWeapon.recoil.x * (Math.random() * 0.5 + 0.5);
        const recoilY = this.currentWeapon.recoil.y * (Math.random() - 0.5);

        this.game.player.pitch += recoilX;
        this.game.player.yaw += recoilY;
    }

    shootProjectile(origin, baseDirection) {
        // Apply Spread
        const spread = this.isAiming ? this.currentWeapon.spread * 0.2 : this.currentWeapon.spread;
        const spreadDir = baseDirection.clone();
        spreadDir.x += (Math.random() - 0.5) * spread;
        spreadDir.y += (Math.random() - 0.5) * spread;
        spreadDir.z += (Math.random() - 0.5) * spread;
        spreadDir.normalize();

        // Raycast for Hitscan (for simplicity and high speed projectiles)
        // In a true physics simulator, we'd spawn a fast moving Cannon.js sphere
        const raycaster = new THREE.Raycaster(origin, spreadDir, 0, this.currentWeapon.range);

        // Gather targets: environment and AI
        const objectsToIntersect = [...this.game.environment.scene.children];
        // Note: For AI, we'd need their meshes
        if (this.game.aiSystem) {
             objectsToIntersect.push(...this.game.aiSystem.getAiMeshes());
        }

        const intersects = raycaster.intersectObjects(objectsToIntersect, true);

        if (intersects.length > 0) {
            const hit = intersects[0];
            this.createHitImpact(hit.point, hit.face.normal);

            // Check if we hit an AI
            if (hit.object.userData && hit.object.userData.isAI) {
                // Determine headshot based on local Y hit point relative to AI center
                const ai = this.game.aiSystem.getAiById(hit.object.userData.id);
                if (ai) {
                    const isHeadshot = (hit.point.y - ai.mesh.position.y) > 0.6; // simple approx
                    const dmg = isHeadshot ? this.currentWeapon.damage * 2 : this.currentWeapon.damage;

                    // If Host, apply damage directly. If client, send event.
                    if (this.game.network.isHost) {
                        ai.takeDamage(dmg);
                    } else {
                        this.game.network.sendToHost({
                            type: 'game_event',
                            event: { type: 'ai_hit', id: ai.id, damage: dmg }
                        });
                    }
                }
            }
        }
    }

    createMuzzleFlash(pos, dir) {
        const flashGeo = new THREE.PlaneGeometry(0.5, 0.5);
        const flashMat = new THREE.MeshBasicMaterial({
            color: 0xffff00,
            transparent: true,
            opacity: 0.8,
            side: THREE.DoubleSide
        });
        const flash = new THREE.Mesh(flashGeo, flashMat);
        flash.position.copy(pos);
        flash.lookAt(pos.clone().add(dir));

        // Random rotation
        flash.rotation.z = Math.random() * Math.PI;

        this.game.environment.scene.add(flash);
        this.muzzleFlashes.push({ mesh: flash, life: 0.05 }); // Lives for 50ms
    }

    createHitImpact(pos, normal) {
        // Simple particle system for impact
        const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
        const mat = new THREE.MeshBasicMaterial({ color: 0x444444 });

        for(let i=0; i<3; i++) {
            const particle = new THREE.Mesh(geo, mat);
            particle.position.copy(pos);

            // Random velocity along normal
            const vel = normal.clone().add(new THREE.Vector3(
                (Math.random()-0.5)*0.5,
                (Math.random()-0.5)*0.5,
                (Math.random()-0.5)*0.5
            )).normalize().multiplyScalar(5 + Math.random()*5);

            this.game.environment.scene.add(particle);
            this.projectiles.push({ mesh: particle, velocity: vel, life: 1.0 }); // Lives for 1s
        }
    }

    update(dt) {
        if (this.isFiring && this.currentWeapon && this.currentWeapon.isAutomatic) {
            this.fire();
        }

        // Update Muzzle Flashes
        for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
            let flash = this.muzzleFlashes[i];
            flash.life -= dt;
            if (flash.life <= 0) {
                this.game.environment.scene.remove(flash.mesh);
                this.muzzleFlashes.splice(i, 1);
            }
        }

        // Update Hit Particles
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            let p = this.projectiles[i];
            p.life -= dt;
            if (p.life <= 0) {
                this.game.environment.scene.remove(p.mesh);
                this.projectiles.splice(i, 1);
            } else {
                p.mesh.position.add(p.velocity.clone().multiplyScalar(dt));
                // Simple gravity
                p.velocity.y -= 9.8 * dt;
                // Fade out
                if (p.mesh.material.opacity !== undefined) {
                     p.mesh.material.opacity = p.life;
                }
            }
        }
    }
}