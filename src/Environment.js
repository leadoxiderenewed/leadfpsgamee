import * as THREE from 'three';
import * as CANNON from 'cannon-es';

export class Environment {
    constructor(game) {
        this.game = game;
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x87ceeb); // sky blue
        // Optional fog for atmosphere
        this.scene.fog = new THREE.FogExp2(0x87ceeb, 0.005);

        this.world = new CANNON.World({
            gravity: new CANNON.Vec3(0, -9.81, 0),
        });

        // Materials
        this.physicsMaterial = new CANNON.Material("standard");
        const physicsContactMaterial = new CANNON.ContactMaterial(
            this.physicsMaterial,
            this.physicsMaterial,
            {
                friction: 0.1,
                restitution: 0.1
            }
        );
        this.world.addContactMaterial(physicsContactMaterial);

        // Keep track of rigidbodies for sync
        this.rigidbodies = [];
    }

    init() {
        this.setupLighting();
        this.buildMap();
    }

    setupLighting() {
        // Ambient Light
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.3);
        this.scene.add(ambientLight);

        // Directional Light (Sun)
        this.sunLight = new THREE.DirectionalLight(0xffffee, 1.5);
        this.sunLight.position.set(100, 200, 50);
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.width = 2048;
        this.sunLight.shadow.mapSize.height = 2048;
        this.sunLight.shadow.camera.near = 0.5;
        this.sunLight.shadow.camera.far = 500;

        const d = 100;
        this.sunLight.shadow.camera.left = -d;
        this.sunLight.shadow.camera.right = d;
        this.sunLight.shadow.camera.top = d;
        this.sunLight.shadow.camera.bottom = -d;

        this.scene.add(this.sunLight);
    }

    buildMap() {
        // Create ground
        const groundGeo = new THREE.PlaneGeometry(200, 200);

        // Simple procedural texture for ground
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#3a4f32'; // dark green/brown
        ctx.fillRect(0, 0, 512, 512);
        for(let i=0; i<1000; i++) {
            ctx.fillStyle = Math.random() > 0.5 ? '#2c3c25' : '#49633e';
            ctx.fillRect(Math.random()*512, Math.random()*512, 4, 4);
        }
        const groundTex = new THREE.CanvasTexture(canvas);
        groundTex.wrapS = THREE.RepeatWrapping;
        groundTex.wrapT = THREE.RepeatWrapping;
        groundTex.repeat.set(20, 20);

        const groundMat = new THREE.MeshStandardMaterial({
            map: groundTex,
            roughness: 0.8
        });
        const groundMesh = new THREE.Mesh(groundGeo, groundMat);
        groundMesh.rotation.x = -Math.PI / 2;
        groundMesh.receiveShadow = true;
        this.scene.add(groundMesh);

        const groundShape = new CANNON.Plane();
        const groundBody = new CANNON.Body({ mass: 0, material: this.physicsMaterial });
        groundBody.addShape(groundShape);
        groundBody.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
        this.world.addBody(groundBody);

        // Add some procedural buildings/covers
        this.createBoxCover(0, 2, -10, 4, 4, 2, 0x666666);
        this.createBoxCover(10, 1.5, -5, 3, 3, 3, 0x777777);
        this.createBoxCover(-15, 3, -15, 6, 6, 4, 0x555555);
        this.createBoxCover(5, 1, 10, 2, 2, 8, 0x888888);
        this.createBoxCover(-8, 2.5, 8, 5, 5, 5, 0x666666);
    }

    createBoxCover(x, y, z, w, h, d, color) {
        const geo = new THREE.BoxGeometry(w, h, d);
        const mat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.7 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);

        const shape = new CANNON.Box(new CANNON.Vec3(w/2, h/2, d/2));
        const body = new CANNON.Body({ mass: 0, material: this.physicsMaterial });
        body.addShape(shape);
        body.position.copy(mesh.position);
        this.world.addBody(body);
    }

    update(dt) {
        // Step physics world
        this.world.step(1/60, dt, 3);

        // Sync rigidbodies to meshes if there were dynamic objects (currently static)
        for(let rb of this.rigidbodies) {
            rb.mesh.position.copy(rb.body.position);
            rb.mesh.quaternion.copy(rb.body.quaternion);
        }
    }
}