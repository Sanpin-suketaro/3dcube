// ==========================================
// 1. 初期設定 (シーン、カメラ、レンダラー)
// ==========================================
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(6, 5, 8);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
document.body.appendChild(renderer.domElement);

const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enablePan = false;
controls.minDistance = 4;
controls.maxDistance = 20;

// キューブ全体をまとめるグループ
const cubeGroup = new THREE.Group();
scene.add(cubeGroup);

let cubes = [];
// 回転軸として使う透明なオブジェクト
const pivot = new THREE.Object3D(); 

// ==========================================
// 2. キューブの生成処理
// ==========================================
function createCubes() {
    // 既存のキューブを削除（リセット用）
    cubes.forEach(c => cubeGroup.remove(c));
    cubes = [];
    
    const geometry = new THREE.BoxGeometry(0.95, 0.95, 0.95);
    const materials = [
        new THREE.MeshBasicMaterial({ color: 0xb71234 }), // 右: 赤
        new THREE.MeshBasicMaterial({ color: 0xff5800 }), // 左: オレンジ
        new THREE.MeshBasicMaterial({ color: 0xffffff }), // 上: 白
        new THREE.MeshBasicMaterial({ color: 0xffd500 }), // 下: 黄
        new THREE.MeshBasicMaterial({ color: 0x009b48 }), // 前: 緑
        new THREE.MeshBasicMaterial({ color: 0x0046ad })  // 後: 青
    ];

    for (let x = -1; x <= 1; x++) {
        for (let y = -1; y <= 1; y++) {
            for (let z = -1; z <= 1; z++) {
                const cube = new THREE.Mesh(geometry, materials);
                cube.position.set(x, y, z);
                
                // 黒い枠線を追加
                const edges = new THREE.EdgesGeometry(geometry);
                const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x000000, linewidth: 2 }));
                cube.add(line);

                cubeGroup.add(cube);
                cubes.push(cube);
            }
        }
    }
}
createCubes();

// ==========================================
// 3. マウス / タッチ操作のロジック
// ==========================================
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let isDragging = false;
let isAnimating = false;
let startPointer = new THREE.Vector2();
let intersectData = null; // クリックしたキューブの情報

let activeGroup = [];     // 回転させる9個のキューブ
let rotationAxis = null;  // 回転させる軸 (x, y, z)
let rotationAngle = 0;    // 現在の回転角度
let targetAngle = 0;      // 目標の回転角度 (90度)

window.addEventListener('pointerdown', (e) => {
    if (isAnimating) return;
    if (e.target !== renderer.domElement) return; // ボタンクリック時は無視

    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    
    const intersects = raycaster.intersectObjects(cubes);
    if (intersects.length > 0) {
        controls.enabled = false; // キューブを掴んだらカメラ操作をロック
        isDragging = true;
        startPointer.set(e.clientX, e.clientY);
        intersectData = intersects[0];
    }
});

window.addEventListener('pointermove', (e) => {
    if (!isDragging || isAnimating || !intersectData) return;
    
    const dx = e.clientX - startPointer.x;
    const dy = e.clientY - startPointer.y;
    
    // ドラッグ距離が15ピクセルを超えたら「回す」と判定
    if (Math.sqrt(dx*dx + dy*dy) > 15) {
        isDragging = false;
        determineRotation(dx, dy, intersectData);
    }
});

window.addEventListener('pointerup', () => {
    isDragging = false;
    controls.enabled = true; // カメラ操作のロックを解除
});

// ==========================================
// 4. ドラッグ方向から回転軸を決定する複雑な計算
// ==========================================
function determineRotation(dx, dy, intersect) {
    // 触れた面の向き（法線）を取得
    const normal = intersect.face.normal.clone().transformDirection(intersect.object.matrixWorld).round();
    const pos = new THREE.Vector3().setFromMatrixPosition(intersect.object.matrixWorld).round();

    // 触れた面に応じて、回転可能な軸を2つに絞る
    let axes = [];
    if (Math.abs(normal.x) === 1) axes = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
    if (Math.abs(normal.y) === 1) axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)];
    if (Math.abs(normal.z) === 1) axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)];

    const mouseDir = new THREE.Vector2(dx, dy).normalize();
    let bestAxis = null;
    let bestScore = -1;
    let direction = 1;

    // マウスの動きと、3D空間上での回転の動きを照らし合わせて最適な軸を選ぶ
    axes.forEach(axis => {
        const moveDir = new THREE.Vector3().crossVectors(normal, axis).normalize();
        const p1 = pos.clone();
        const p2 = pos.clone().add(moveDir);
        
        // 3D座標をスクリーンの2D座標に変換
        p1.project(camera);
        p2.project(camera);
        
        const screenDir = new THREE.Vector2(p2.x - p1.x, -(p2.y - p1.y)).normalize();
        const score = mouseDir.dot(screenDir);
        
        if (Math.abs(score) > bestScore) {
            bestScore = Math.abs(score);
            bestAxis = axis;
            direction = score > 0 ? 1 : -1;
        }
    });

    rotateLayer(pos, bestAxis, direction);
}

// 回転させるグループ（9個）を集めてPivot(回転軸)にくっつける
function rotateLayer(pos, axis, dir) {
    isAnimating = true;
    rotationAxis = axis;
    targetAngle = dir * Math.PI / 2; // 90度回転
    rotationAngle = 0;

    activeGroup = [];
    scene.add(pivot);
    pivot.rotation.set(0,0,0);
    pivot.updateMatrixWorld();

    cubes.forEach(cube => {
        const cPos = new THREE.Vector3().setFromMatrixPosition(cube.matrixWorld).round();
        // 軸に合致する座標を持つブロックを抽出
        if (axis.x === 1 && Math.abs(cPos.x - pos.x) < 0.1) activeGroup.push(cube);
        if (axis.y === 1 && Math.abs(cPos.y - pos.y) < 0.1) activeGroup.push(cube);
        if (axis.z === 1 && Math.abs(cPos.z - pos.z) < 0.1) activeGroup.push(cube);
    });

    activeGroup.forEach(cube => pivot.attach(cube));
}

// 浮動小数点誤差によってキューブが歪むのを防ぐための補正
function snapRotation(cube) {
    const mat = new THREE.Matrix4().extractRotation(cube.matrixWorld);
    const right = new THREE.Vector3(1,0,0).applyMatrix4(mat).round();
    const up = new THREE.Vector3(0,1,0).applyMatrix4(mat).round();
    const forward = new THREE.Vector3(0,0,1).applyMatrix4(mat).round();
    
    const newMat = new THREE.Matrix4().makeBasis(right, up, forward);
    cube.quaternion.setFromRotationMatrix(newMat);
}

// ==========================================
// 5. アニメーションループ
// ==========================================
function animate() {
    requestAnimationFrame(animate);

    if (isAnimating) {
        const speed = 0.15; // 回転スピード
        const step = speed * Math.sign(targetAngle);
        rotationAngle += step;

        // 目標の角度（90度）に達したら終了処理
        if (Math.abs(rotationAngle) >= Math.abs(targetAngle)) {
            pivot.rotateOnWorldAxis(rotationAxis, targetAngle - (rotationAngle - step));
            pivot.updateMatrixWorld();

            activeGroup.forEach(cube => {
                cubeGroup.attach(cube);
                cube.position.round(); // 位置のズレを修正
                snapRotation(cube);    // 回転のズレを修正
            });

            scene.remove(pivot);
            isAnimating = false;
        } else {
            pivot.rotateOnWorldAxis(rotationAxis, step);
        }
    }

    controls.update();
    renderer.render(scene, camera);
}
animate();

// ウィンドウのサイズ変更対応
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// ==========================================
// 6. UIボタンの処理 (シャッフル & リセット)
// ==========================================
document.getElementById('shuffle-btn').addEventListener('click', () => {
    if (isAnimating) return;
    
    // アニメーションなしでランダムに20回まわす
    for (let i = 0; i < 20; i++) {
        const axes = [new THREE.Vector3(1,0,0), new THREE.Vector3(0,1,0), new THREE.Vector3(0,0,1)];
        const axis = axes[Math.floor(Math.random() * 3)];
        const posVal = [-1, 0, 1][Math.floor(Math.random() * 3)];
        const dir = Math.random() > 0.5 ? 1 : -1;

        const group = [];
        cubes.forEach(cube => {
            const cPos = new THREE.Vector3().setFromMatrixPosition(cube.matrixWorld).round();
            if (axis.x === 1 && Math.abs(cPos.x - posVal) < 0.1) group.push(cube);
            if (axis.y === 1 && Math.abs(cPos.y - posVal) < 0.1) group.push(cube);
            if (axis.z === 1 && Math.abs(cPos.z - posVal) < 0.1) group.push(cube);
        });

        scene.add(pivot);
        pivot.rotation.set(0,0,0);
        pivot.updateMatrixWorld();
        group.forEach(cube => pivot.attach(cube));

        pivot.rotateOnWorldAxis(axis, dir * Math.PI / 2);
        pivot.updateMatrixWorld();

        group.forEach(cube => {
            cubeGroup.attach(cube);
            cube.position.round();
            snapRotation(cube);
        });
        scene.remove(pivot);
    }
});

document.getElementById('reset-btn').addEventListener('click', () => {
    if (isAnimating) return;
    createCubes(); // キューブを初期状態で作り直す
});