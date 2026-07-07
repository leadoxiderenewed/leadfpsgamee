import * as THREE from 'three';
import { Environment } from './Environment.js';
import { Player } from './Player.js';
import { NetworkManager } from './NetworkManager.js';
import { WeaponSystem } from './WeaponSystem.js';
import { AISystem } from './AISystem.js';
import { UIManager } from './UIManager.js';

export class Game {
    constructor() {
        this.state = 'menu'; // menu, lobby, prep, combat

        // Setup ThreeJS Renderer
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        document.body.appendChild(this.renderer.domElement);

        window.addEventListener('resize', () => this.onWindowResize(), false);

        // Sub-systems
        this.ui = new UIManager(this);
        this.network = new NetworkManager(this);
        this.environment = new Environment(this);
        this.weaponSystem = new WeaponSystem(this);
        this.aiSystem = new AISystem(this);

        this.player = null;
        this.remotePlayers = {}; // id -> { mesh, nameTag }

        this.clock = new THREE.Clock();

        // Wait for user interaction to start rendering loop
        this.animate = this.animate.bind(this);
    }

    init() {
        this.network.init();
        this.environment.init();
        requestAnimationFrame(this.animate);
    }

    startSinglePlayer() {
        this.state = 'prep';
        this.network.isHost = true; // Act as host for logic
        this.ui.showScreen('prep-phase');
        this.ui.startPrepTimer();
    }

    startPrepPhase() {
        this.state = 'prep';
        this.ui.showScreen('prep-phase');
        this.ui.startPrepTimer();
    }

    startCombat() {
        this.state = 'combat';
        this.ui.showScreen('hud');

        // Initialize local player
        if (!this.player) {
            this.player = new Player(this);
            const loadout = this.ui.getLoadout();
            this.player.init(loadout);
        }

        // Lock pointer for FPS controls
        if (document.body.requestPointerLock) {
            document.body.requestPointerLock();
        }

        // Initialize AI if host
        if (this.network.isHost) {
            this.aiSystem.init();
            this.aiSystem.spawnWave(1);
        }
    }

    updateRemotePlayer(id, stateData) {
        if (!this.remotePlayers[id]) {
            // Create a simple mesh for remote player
            const geo = new THREE.CylinderGeometry(0.5, 0.5, 1.8, 16);
            const mat = new THREE.MeshStandardMaterial({ color: 0x00ff00 });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.castShadow = true;
            mesh.receiveShadow = true;

            // "Head" / visor indicator
            const visorGeo = new THREE.BoxGeometry(0.6, 0.2, 0.4);
            const visorMat = new THREE.MeshStandardMaterial({ color: 0x222222 });
            const visor = new THREE.Mesh(visorGeo, visorMat);
            visor.position.set(0, 0.7, 0.25);
            mesh.add(visor);

            this.environment.scene.add(mesh);
            this.remotePlayers[id] = { mesh };
        }

        const remote = this.remotePlayers[id].mesh;
        // Interpolation would go here in a full AAA engine, for now direct set
        if (stateData.position) {
            remote.position.set(stateData.position.x, stateData.position.y, stateData.position.z);
        }
        if (stateData.rotation) {
            remote.rotation.set(0, stateData.rotation.y, 0);
            remote.children[0].rotation.set(stateData.rotation.x, 0, 0); // pitch head
        }

        // Handle shooting visual
        if (stateData.isShooting) {
            this.weaponSystem.createMuzzleFlash(remote.position.clone().add(new THREE.Vector3(0, 0.5, 0)), new THREE.Vector3(0,0,1).applyEuler(remote.rotation));
        }
    }

    handlePlayerDisconnect(id) {
        if (this.remotePlayers[id]) {
            this.environment.scene.remove(this.remotePlayers[id].mesh);
            delete this.remotePlayers[id];
        }
    }

    handleNetworkEvent(event) {
        // Handle global events like objective updates, game over, etc.
    }

    onWindowResize() {
        if (this.player && this.player.camera) {
            this.player.camera.aspect = window.innerWidth / window.innerHeight;
            this.player.camera.updateProjectionMatrix();
        }
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }

    animate() {
        requestAnimationFrame(this.animate);

        const dt = this.clock.getDelta();

        if (this.state === 'combat') {
            this.environment.update(dt);
            if (this.player) {
                this.player.update(dt);
            }
            this.weaponSystem.update(dt);
            this.aiSystem.update(dt);

            // Render from player camera
            if (this.player && this.player.camera) {
                this.renderer.render(this.environment.scene, this.player.camera);
            }
        } else {
            // Render a static scene or something for menu
            // For now just don't render to save resources
        }
    }
}