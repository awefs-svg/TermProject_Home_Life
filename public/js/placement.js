const houseGrid = document.getElementById('house-grid');
const wallGrid = document.getElementById('wall-grid');
const gardenGrid = document.getElementById('garden-grid');

const placementMessage = document.getElementById('placement-message');
const cancelPlacementBtn = document.getElementById('cancelPlacementBtn');
const rotateFurnitureBtn = document.getElementById('rotateFurnitureBtn');

// 배치 영역별 정보
const placementAreas = {
    inside: {
        element: houseGrid,
        columns: 8,
        rows: 6,
        occupiedCells: []
    },
    wall: {
        element: wallGrid,
        columns: 8,
        rows: 2,
        occupiedCells: []
    },
    garden:{
        element: gardenGrid,
        columns: 8,
        rows: 6,
        occupiedCells: []
    }
};

// 현재 선택된 배치 영역
let selectedArea = 'inside';

// 상품의 설치 가능 영역 반환
function getItemArea(item){
    if (!item.width || !item.height){
        return null;
    }
    if (item.category === 'furniture' ||
        item.category === 'decoration'){
        return 'inside';
    }
    if (item.category === 'wall'){
        return 'wall';
    }
    if (['yard', 'outdoor', 'plot'].includes(item.category)){
        return 'garden';
    }
    return null;
}

// 벽지 및 바닥 상품 확인
function isDesignItem(item){
    return (
        (item.category === 'wall' &&
         item.subcategory === 'wallpaper') ||
        item.category === 'floor') 
        && item.width === null && item.height === null;
}

// 이미지가 없는 상품의 기본 이모지
const itemIcons = {
    sofa: '🛋️',
    bed: '🛏️',
    wardrobe: '🚪',
    desk: '🖥️',
    chair: '🪑',
    bookshelf: '📚',
    table: '🪑',
    drawer: '🗄️',
    doll: '🧸',
    plant: '🪴',
    lamp: '💡',
    rug: '🟫',
    vase: '🏺',
    mirror: '🪞',
    clock: '🕐',
    window: '🪟',
    painting: '🖼️',
    wallpaper: '🎨',
    wood: '🟫',
    tile: '⬜',
    vegetable: '🌱',
    fruit: '🌱',
    farmland: '🟫',
    pond: '💧',
    fountain: '⛲',
    fence: '🪵',
    tree: '🌳',
    path: '🪨',
    outdoor_decor: '🏡'
};

let selectedFurniture = null;
let rotated = false;
let hoverCell = null;
let isPlacing = false; // 가구 배치 요청 중복 실행 방지


// 반투명 미리보기 생성
const preview = document.createElement('div');
preview.className = 'furniture-preview';
houseGrid.appendChild(preview);

// 현재 가구의 회전된 크기 반환
function getFurnitureSize() {
    if (rotated){
        return {
            width: selectedFurniture.height,
            height: selectedFurniture.width
        };
    }
    return {
        width : selectedFurniture.width,
        height : selectedFurniture.height
    };
}

// 배치 가능한 위치인지 검사
function canPlace(column, row, width, height){
    // 현재 배치 영역 정보
    const grid = placementAreas[selectedArea];

    // 격자 밖으로 벗어나는지 확인
    if (column < 0 || row < 0 || column + width > grid.columns || row + height > grid.rows){
        return false;
    }
    // 이미 가구가 놓인 칸인지 확인
    for (let r = row; r < row + height; r++){
        for (let c = column; c < column + width; c++){
            if (grid.occupiedCells.includes(r*grid.columns + c)){
                return false;
            }
        }
    }
    return true;
}

// 배치 미리보기 업데이트
function updatePreview(column, row){
    if (selectedFurniture === null){
        preview.style.display = 'none';
        return ;
    }
    // 현재 배치 영역
    const grid = placementAreas[selectedArea];
    // 부모 요소가 다른 경우에만 이동
    if (preview.parentElement !== grid.element){
        grid.element.appendChild(preview);
    }

    const size = getFurnitureSize();
    preview.style.display = 'flex';

    // 미리보기 위치
    preview.style.left = (column / grid.columns * 100) + '%';
    preview.style.top = (row / grid.rows * 100) + '%';

    // 미리보기 크기
    preview.style.width = (size.width / grid.columns * 100) + '%';
    preview.style.height = (size.height / grid.rows * 100) + '%';

    // 기존 미리보기 요소 모두 제거
    preview.replaceChildren();

    // 실제 이미지가 있으면 미리보기에도 표시
    let visual;
    if (selectedFurniture.image_path){
        visual = document.createElement('img');
        visual.src = selectedFurniture.image_path;
        visual.alt = selectedFurniture.name;
    }else{
        visual = document.createElement('span');
        visual.textContent = selectedFurniture.emoji;
    }
    if (rotated){
        visual.style.transform = 'rotate(90deg)';
    }
    preview.appendChild(visual);

    // 남은 설치 가능 수량
    const remaining = movingFurniture !== null ? 1
    : getStoredItems(selectedFurniture.item_id).length;
    
    // 배치 가능 여부에 따라 색상 변경
    if (canPlace(column, row, size.width, size.height)){
        preview.style.backgroundColor = 'rgba(100, 180, 100, 0.4)';
        preview.style.borderColor = '#6a9b60';
        placementMessage.textContent = 
            `${selectedFurniture.name} 배치 가능 ` +
            `(남은 수량: ${remaining}개)`;
    }
    else {
        preview.style.backgroundColor = 'rgba(220, 80, 80, 0.4)';
        preview.style.borderColor = '#c65a5a';
        placementMessage.textContent = 
            `배치할 수 없는 위치입니다. ` +
            `(남은 수량: ${remaining}개)`;
    }
}

// 벽지 및 바닥 적용
async function applyDesign(item){
    if (isManaging || isPlacing){
        return;
    }
    if (!await showConfirm(
        '디자인 변경',
        `${item.name}을(를) 적용하시겠습니까?\n기존 디자인은 보관함으로 회수됩니다.`,
        '적용하기'
    )){
        return;
    }
    isManaging = true;
    try{
        const response = await fetch('/api/inventory/design', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`
            },
            body: JSON.stringify({
                inventory_id: item.inventory_id
            })
        });
        const data = await response.json();
        if (!response.ok){
            throw new Error(data.message);
        }
        await loadPlacedFurniture();
        inventoryModal.close();
        showInside();
    }catch(error){
        inventoryMessage.textContent = error.message;
    }finally{
        isManaging = false;
    }
}

// 배치할 가구 선택
function selectFurniture(item) {
    // 배치 요청 진행 중에는 선택 불가
    if (isPlacing || isManaging) {
        return;
    }
    // 이미 설치한 아이템 검사
    if (item.area !== null){
        return;
    }

    // 상품의 배치 가능 영역 확인
    const area = getItemArea(item);
    if (!area){
        inventoryMessage.textContent = '설치할 수 없는 아이템입니다.';
        return;
    }

    // 배치할 영역 저장
    selectedArea = area;
    selectedFurniture = {
        inventory_id: item.inventory_id,
        item_id: item.item_id,
        name: item.name,
        emoji: itemIcons[item.subcategory] || '📦',
        image_path: item.image_path,
        width: item.width,
        height: item.height
    };

    rotated = false;
    hoverCell = null;
    preview.style.display = 'none';
    inventoryModal.close();
    
    if (selectedArea === 'garden'){
        showOutside();
    }
    else {
        showInside();
    }

    rotateFurnitureBtn.hidden = false;
    cancelPlacementBtn.hidden = false;
    placementMessage.hidden = false;

    // 설치 가능한 수량 조회
    const remaining = getStoredItems(item.item_id).length;

    // 설치 영역 안내
    const areaName = selectedArea === 'garden' ? '정원'
        : selectedArea === 'wall' ? '벽면' : '실내';

    placementMessage.textContent = 
        `${item.name}의 ${areaName} 위치를 선택하세요. `
        + `(남은 수량: ${remaining}개)`;
}

// 가구 설치 취소
function cancelPlacement(){
    // 서버에 배치 요청 중이면 취소하지 않음
    if (isPlacing) { 
        return;
    }
    // 이동 중이었다면 기존 위치 복원
    if (movingFurniture !== null){
        movingFurniture = null;
        redrawPlacedFurniture();
    }
    selectedFurniture = null;
    rotated = false;
    hoverCell = null;
    // 미리보기 숨김
    preview.style.display = 'none';
    // 설치 취소 버튼 숨김
    rotateFurnitureBtn.hidden = true;
    cancelPlacementBtn.hidden = true;

    placementMessage.textContent = '';
    placementMessage.hidden = true;
}

// 가구 회전
function rotateFurniture(){
    // 배치 요청 중에는 회전 방지
    if (selectedFurniture === null || isPlacing){
        return ;
    }
    rotated = !rotated;
    placementMessage.textContent = '가구 방향을 변경했습니다.';
    // 현재 미리보기 위치에서 바로 회전 반영
    if (hoverCell !== null) {
        updatePreview(hoverCell.column, hoverCell.row);
    }
}

// 저장된 가구를 화면에 표시
function renderPlacedFurniture(item) {
    const grid = placementAreas[item.area];
    if (!grid){
        return;
    }

    const width = item.rotated ? item.height : item.width;
    const height = item.rotated ? item.width : item.height;
    const column = item.grid_x;
    const row = item.grid_y;

    const furniture = document.createElement('div');
    furniture.className = 'placed-furniture';
    // 추후 이동 및 회수 기능에 사용할 ID
    furniture.dataset.inventoryId = item.inventory_id;
    // 실제 이미지가 있으면 이미지 표시
    let visual;
    // 실제 이미지 또는 임시 이모지 출력
    if (item.image_path) {
        visual = document.createElement('img');
        visual.src = item.image_path;
        visual.alt = item.name;
    } else {
        visual = document.createElement('span');
        visual.textContent =
            itemIcons[item.subcategory] || '📦';
    }
    // 회전 상태 적용
    if (item.rotated) {
        visual.style.transform = 'rotate(90deg)';
    }
    furniture.appendChild(visual);

    // 가구 배치 위치
    furniture.style.left = (column / grid.columns * 100) + '%';
    furniture.style.top = (row / grid.rows * 100) + '%';

    // 가구 크기
    furniture.style.width = (width / grid.columns * 100) + '%';
    furniture.style.height = (height / grid.rows * 100) + '%';

    // 설치된 가구 클릭 시 관리 화면 표시
    furniture.addEventListener('click', event => {
        // 다른 가구를 배치하는 중에는 관리 화면을 열지 않음
        if (selectedFurniture !== null || isPlacing
            || isManaging || isFarming){
            return;
        }
        event.stopPropagation();

        // 밭은 농사 기능으로 연결
        if (item.category === 'plot'){
            handlePlotClick(item);
        }
        else{
           openFurnitureManager(item); 
        }
    });
    grid.element.appendChild(furniture);

    // 가구가 차지한 칸 기록
    for (let r = row; r < row + height; r++) {
        for (let c = column; c < column + width; c++) {
            grid.occupiedCells.push(r * grid.columns + c);
        }
    }
}

//  DB에 저장된 가구 배치 상태 복원
async function loadPlacedFurniture() {
    const response = await fetch('/api/inventory', {
        headers: {
            Authorization: `Bearer ${accessToken}`
        }
    });
    const data = await response.json();
    if (!response.ok) {
        throw new Error(
            data.message || '가구 배치 정보 조회 실패'
        );
    }

    inventoryProducts = data;

    // 재배 중인 작물 정보 조회
    await loadFarmCrops();
    // 기존 화면 출력 함수 재사용
    redrawPlacedFurniture();
    // 밭 위에 작물 표시
    updateFarmVisuals();
}

// 배치 영역별 마우스 이벤트 등록
for (const [area, grid] of Object.entries(placementAreas)){
    // 마우스 이동 시 미리보기 표시
    grid.element.addEventListener('mousemove', event => {
        if (selectedFurniture === null ||
            selectedArea !== area ||
            isPlacing){
            return;
        }

        const rect = grid.element.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const column = Math.floor(x / (rect.width / grid.columns));
        const row = Math.floor(y / (rect.height / grid.rows));

        if (column < 0 || column >= grid.columns ||
            row < 0 || row >= grid.rows){
            preview.style.display = 'none';
            hoverCell = null;
            return;
        }
        hoverCell = { column, row };
        updatePreview(column, row);
    });

    // 격자 밖으로 이동 시 미리보기 숨김
    grid.element.addEventListener('mouseleave', () => {
        if (selectedArea !== area){
            return;
        }
        hoverCell = null;
        preview.style.display = 'none';
    });

    // 격자 클릭 시 실제 아이템 배치
    grid.element.addEventListener('click', async event => {
        if (selectedFurniture === null ||
            selectedArea !== area ||
            isPlacing || isManaging){
            return;
        }

        const rect = grid.element.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const column = Math.floor(x / (rect.width / grid.columns));
        const row = Math.floor(y / (rect.height / grid.rows));
        const size = getFurnitureSize();

        if (!canPlace(column, row, size.width, size.height)){
            placementMessage.textContent = '배치할 수 없는 위치입니다.';
            return;
        }

        isPlacing = true;
        rotateFurnitureBtn.disabled = true;
        cancelPlacementBtn.disabled = true;
        let saved = false;

        // 연속 배치 가능 여부
        let continuePlacement = false;

        // 현재 상품 및 이동 상태 저장
        const itemId = selectedFurniture.item_id;
        const isMoving = movingFurniture !== null;
        try{
            const response = await fetch('/api/inventory/place', {
                method: movingFurniture !== null ? 'PUT' : 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${accessToken}`
                },
                body: JSON.stringify({
                    inventory_id: selectedFurniture.inventory_id,
                    // 실제 배치 영역 전송
                    area: selectedArea,
                    grid_x: column,
                    grid_y: row,
                    rotated: rotated ? 1 : 0
                })
            });
            const data = await response.json();
            if (!response.ok){
                throw new Error(data.message);
            }
            saved = true;
            // 서버의 최신 보관함 및 배치 정보 조회
            await loadPlacedFurniture();
            // 신규 설치인 경우 연속 배치 확인
            if (!isMoving) {
                const remainingItems = getStoredItems(itemId);
                if (remainingItems.length > 0) {
                    // 다음 보관 아이템으로 변경
                    selectedFurniture.inventory_id =
                        remainingItems[0].inventory_id;

                    continuePlacement = true;

                    hoverCell = null;
                    preview.style.display = 'none';
                    placementMessage.textContent =
                        `${selectedFurniture.name} 설치 완료! ` +
                        `(남은 수량: ${remainingItems.length}개)`;
                }
            }
        }catch(error){
            console.error('아이템 배치 오류:', error);
            if (!saved){
                placementMessage.hidden = false;
                placementMessage.textContent = error.message;
            }else{
                alert('저장은 완료되었습니다. 화면을 새로고침 해주세요.');
            }
        }finally{
            isPlacing = false;
            rotateFurnitureBtn.disabled = false;
            cancelPlacementBtn.disabled = false;
            // 남은 아이템이 없거나 이동 완료 시 종료
            if (saved && !continuePlacement){
                movingFurniture = null;
                cancelPlacement();
            }
        }
    });
}

// 적용된 벽지 및 바닥 클릭 시 관리 모달 표시
for (const area of ['inside', 'wall']) {
    const grid = placementAreas[area];
    grid.element.addEventListener('click', event => {
        // 아이템 배치 및 관리 중에는 실행하지 않음
        if (selectedFurniture !== null ||
            isPlacing || isManaging) {
            return;
        }
        // 설치된 가구나 장식품 클릭은 제외
        if (event.target.closest('.placed-furniture')) {
            return;
        }
        // 현재 영역에 적용된 디자인 조회
        const design = inventoryProducts.find(item =>
            item.area === area &&
            isDesignItem(item)
        );
        if (design) {
            openFurnitureManager(design);
        }
    });
}
