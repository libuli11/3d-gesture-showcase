  // ====================================================================
        // THREE.JS 基础初始化
        // ====================================================================
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
        const renderer = new THREE.WebGLRenderer({ antialias: true });
        
        renderer.setSize(window.innerWidth, window.innerHeight);
        document.body.appendChild(renderer.domElement);
        camera.position.set(0, 2, 8);
        
        // 环境光和模拟工作室灯光
        scene.add(new THREE.AmbientLight(0xffffff, 0.8));
        const keyLight = new THREE.DirectionalLight(0xffffff, 5);
        keyLight.position.set(5, 5, 5);
        scene.add(keyLight);
        scene.fog = new THREE.Fog(0x111111, 5, 30); // 增加沉浸感

        // ====================================================================
        // 产品模型和状态管理
        // ====================================================================
        let productModel = new THREE.Group();
        let isExploded = false;
        const raycaster = new THREE.Raycaster();

        // 占位产品模型 (模拟汽车或复杂机械)
        function createProductModel() {
            // 核心部分 (车身/主体)
            const core = new THREE.Mesh(
                new THREE.BoxGeometry(2, 1, 4),
                new THREE.MeshPhysicalMaterial({ color: 0xe74c3c, metalness: 0.9, roughness: 0.2 })
            );
            core.position.y = 0.5;
            core.name = "Core";

            // 组件 A (轮胎/附件) - 用于分解
            const componentA = new THREE.Mesh(
                new THREE.SphereGeometry(0.5, 16, 16),
                new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.5, roughness: 0.5 })
            );
            componentA.position.set(-1.5, 0.5, 0);
            componentA.name = "ComponentA";

            // 组件 B (引擎/内部结构) - 用于分解
            const componentB = new THREE.Mesh(
                new THREE.TorusGeometry(0.8, 0.2, 16, 32),
                new THREE.MeshStandardMaterial({ color: 0x333333 })
            );
            componentB.position.set(0, 1.5, 0);
            componentB.name = "ComponentB";

            productModel.add(core, componentA, componentB);
            scene.add(productModel);
        }
        createProductModel();
        
        // 存储初始位置，用于分解/聚合
        const initialPositions = new Map();
        productModel.children.forEach(child => {
            initialPositions.set(child.name, child.position.clone());
        });

        // ====================================================================
        // 核心交互：产品分解/聚合
        // ====================================================================
        
        function toggleExplodedView(explode) {
            if (explode === isExploded) return;
            isExploded = explode;
            
            productModel.children.forEach(child => {
                const target = initialPositions.get(child.name);
                let finalPosition;

                if (explode) {
                    // 爆炸视图：将组件推向远离核心的方向
                    finalPosition = target.clone().add(child.position.clone().normalize().multiplyScalar(4));
                } else {
                    // 聚合：返回初始位置
                    finalPosition = target;
                }

                new TWEEN.Tween(child.position)
                    .to(finalPosition, 800)
                    .easing(TWEEN.Easing.Quadratic.InOut)
                    .start();
            });
        }
        
        // ====================================================================
        // 核心交互：颜色定制 (虚拟热点)
        // ====================================================================
        
        // 在 3D 空间中创建颜色选择器热点 (简化为 Three.js 几何体)
        const colorHotspots = [];
        const colors = [0xe74c3c, 0x3498db, 0x2ecc71];
        
        colors.forEach((hex, index) => {
            const swatch = new THREE.Mesh(
                new THREE.SphereGeometry(0.3, 16, 16),
                new THREE.MeshPhysicalMaterial({ color: hex, emissive: hex, emissiveIntensity: 1, metalness: 0.5 })
            );
            swatch.position.set(-4, 1, 1 - index * 2);
            swatch.userData.color = hex;
            scene.add(swatch);
            colorHotspots.push(swatch);
        });

        // 颜色切换函数
        function changeProductColor(hexColor) {
            productModel.getObjectByName("Core").material.color.set(hexColor);
            document.querySelectorAll('.color-swatch').forEach(swatch => {
                swatch.style.borderColor = (swatch.getAttribute('data-color') == hexColor) ? '#fff' : 'transparent';
            });
            document.getElementById('status-text').textContent = `🎨 颜色已切换到 #${hexColor.toString(16)}`;
        }
        
        // 初始化 UI 颜色边框
        document.querySelectorAll('.color-swatch').forEach(swatch => {
            swatch.addEventListener('click', () => changeProductColor(parseInt(swatch.getAttribute('data-color'))));
        });
        
        // ====================================================================
        // 动画循环
        // ====================================================================
        
        function animate() {
            requestAnimationFrame(animate);

            TWEEN.update(); // 更新 TWEEN 动画
            productModel.rotation.y += 0.005; // 自动旋转产品

            renderer.render(scene, camera);
        }
        animate();

        window.addEventListener('resize', () => {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
        });

        // ====================================================================
        // MEDIAPIPE HANDS & 交互逻辑
        // ====================================================================
        const webcamElement = document.getElementById('webcam');
        const statusElement = document.getElementById('status-text');
        
        const hands = new Hands({locateFile: (file) => {
            return `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`;
        }});

        hands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7
        });

        hands.onResults(onResults);
        
        const cameraStream = new Camera(webcamElement, {
            onFrame: async () => {
                await hands.send({image: webcamElement});
            },
            width: 640,
            height: 480
        });

        cameraStream.start().then(() => {
            statusElement.textContent = "✅ 摄像头已启动。请使用手势。";
        }).catch(err => {
            statusElement.textContent = "❌ 错误：无法访问摄像头。";
            console.error("Camera access error:", err);
        });

        // 状态变量
        let lastHandPos = null;
        let isRaycasting = false;

        // 工具函数：计算关键点距离
        function getLandmarkDistance(l1, l2) {
            return Math.sqrt(Math.pow(l1.x - l2.x, 2) + Math.pow(l1.y - l2.y, 2));
        }

        // 核心逻辑：手势检测和 3D 交互
        function onResults(results) {
            const handCount = results.multiHandLandmarks ? results.multiHandLandmarks.length : 0;
            
            // --- 1. 颜色定制 (Raycasting) ---
            if (handCount > 0) {
                // 使用食指尖 (8号点) 作为射线起点
                const indexTip = results.multiHandLandmarks[0][8];
                
                // 将屏幕坐标转换为归一化设备坐标 (NDC)
                const ndcCoords = new THREE.Vector2(
                    indexTip.x * 2 - 1,
                    -(indexTip.y * 2 - 1)
                );
                
                raycaster.setFromCamera(ndcCoords, camera);
                const intersects = raycaster.intersectObjects(colorHotspots);
                
                if (intersects.length > 0) {
                    const intersectedColor = intersects[0].object.userData.color;
                    if (intersectedColor && !isRaycasting) {
                        changeProductColor(intersectedColor);
                        isRaycasting = true; // 避免重复触发
                        setTimeout(() => isRaycasting = false, 500);
                    }
                } else {
                    isRaycasting = false;
                }
            }


            // --- 2. 产品分解 (Explode) ---
            if (handCount === 2) {
                // 检测双手张开距离
                const hand1Palm = results.multiHandLandmarks[0][0];
                const hand2Palm = results.multiHandLandmarks[1][0];
                const distance = getLandmarkDistance(hand1Palm, hand2Palm);
                
                const EXPLODE_DISTANCE_THRESHOLD = 0.5; // 经验值
                
                if (distance > EXPLODE_DISTANCE_THRESHOLD) {
                    statusElement.textContent = "🖐️🖐️ 双手张开：分解视图！";
                    toggleExplodedView(true);
                } else {
                    statusElement.textContent = "👐👐 双手聚合：返回！";
                    toggleExplodedView(false);
                }
                lastHandPos = null; // 重置漫游状态
                return;
            } else {
                toggleExplodedView(false); // 只有一只手或没有手，则聚合
            }

            // --- 3. 手势漫游 (Hand Translation) ---
            if (handCount === 1) {
                const palmCenter = results.multiHandLandmarks[0][0];
                
                if (lastHandPos) {
                    // 计算手掌的屏幕位移
                    const dx = palmCenter.x - lastHandPos.x;
                    const dy = palmCenter.y - lastHandPos.y;

                    // 将 2D 位移映射到 3D 相机移动
                    const CAMERA_SENSITIVITY = 10;
                    
                    // X轴平移 (左右漫游)
                    camera.position.x -= dx * CAMERA_SENSITIVITY;
                    // Y轴平移 (上下漫游)
                    camera.position.y += dy * CAMERA_SENSITIVITY * camera.aspect;

                    // 限制漫游范围
                    camera.position.x = Math.max(-10, Math.min(10, camera.position.x));
                    camera.position.y = Math.max(-5, Math.min(10, camera.position.y));
                    
                    statusElement.textContent = "✋ 漫游中：平移相机。";
                }
                lastHandPos = { x: palmCenter.x, y: palmCenter.y };
            } else {
                lastHandPos = null;
                if (!isExploded) {
                    statusElement.textContent = "追踪中... 请平移一只手。";
                }
            }
        }
    </script>
</body>
</html>