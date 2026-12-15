// 로그인 성공 시 발급받는 JWT
let accessToken = null;
// HTML 요소 가져오기
const authScreen = document.getElementById('auth-screen');
const gameScreen = document.getElementById('game-screen');
const authForm = document.getElementById('auth-form');
const authSubmit = document.getElementById('auth-submit');
const authToggle = document.getElementById('auth-toggle');
const authMessage = document.getElementById('auth-message');
const userCoins = document.getElementById('user-coins');

// 현재 화면 모드 (false: 로그인 , true: 회원가입)
let isSignup = false;

// 로그인한 사용자 정보 및 코인 조회
async function loadUser() {
    const response = await fetch('/api/me',{
        headers:{Authorization: `Bearer ${accessToken}`}
    });
    const user = await response.json();

    if(!response.ok){ throw new Error(user.message || '사용자 정보를 불러오지 못했습니다.');}
    // DB에 저장된 보유 코인 표시
    userCoins.textContent = user.coins;
    return user;
}

// 회원가입 <-> 로그인 화면 전환
authToggle.addEventListener('click', function(){
    isSignup = !isSignup;
    authSubmit.textContent = isSignup ? '회원가입' : '로그인';
    authToggle.textContent = isSignup ? '로그인하기' : '회원가입';
    authMessage.textContent = '';
});

// 회원가입 및 로그인 요청
authForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    
    const url = isSignup ? '/api/signup' : '/api/login';
    authMessage.textContent = '';
    authSubmit.disabled = true;

    // 새로운 로그인 요청을 시작할 때 이전 인증 정보 초기화
    if(!isSignup){ accessToken = null; }
    try{
        const response = await fetch(url,{
            method: 'POST',
            headers:{'Content-Type' : 'application/json'},
            body: JSON.stringify({ username, password })
        });
        const result = await response.json();
        if(!response.ok){ throw new Error(result.message || '요청에 실패했습니다.');}
        
        // 회원가입 성공 시 로그인 화면으로 전환
        if (isSignup){
            isSignup = false;
            authSubmit.textContent = '로그인';
            authToggle.textContent = '회원가입';

            authMessage.textContent = '회원가입이 완료되었습니다. 로그인해주세요.';
            return;
        }
        // 로그인 성공 시 JWT 저장
        accessToken = result.accessToken;
        // 로그인한 사용자의 실제 코인 조회
        await loadUser();
        // 이전에 설치한 가구 복원
        await loadPlacedFurniture();
        // 게임 화면 표시
        authScreen.hidden = true;
        gameScreen.hidden = false;
    } catch(error){
        accessToken = null;
        authMessage.textContent = error.message;
    } finally{
        authSubmit.disabled = false;
    }
});

// 게임 코드 
function showInside() {
    document.getElementById('inside').style.display = 'block';
    document.getElementById('outside').style.display = 'none';
}
function showOutside() {
    document.getElementById('inside').style.display = 'none';
    document.getElementById('outside').style.display = 'block';
}

showInside();

const houseGrid = document.getElementById('house-grid');
const placementMessage = document.getElementById('placement-message');
const cancelPlacementBtn = document.getElementById('cancelPlacementBtn');
const rotateFurnitureBtn = document.getElementById('rotateFurnitureBtn');

const gridColumns = 8;
const gridRows = 6;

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

// 이미 가구가 차지한 칸 저장
const occupiedCells = [];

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
    // 격자 밖으로 벗어나는지 확인
    if (column < 0 || row < 0 || column + width > gridColumns || row + height > gridRows){
        return false;
    }
    // 이미 가구가 놓인 칸인지 확인
    for (let r = row; r < row + height; r++){
        for (let c = column; c < column + width; c++){
            if (occupiedCells.includes(r*gridColumns + c)){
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
    const size = getFurnitureSize();
    preview.style.display = 'flex';

    // 미리보기 위치
    preview.style.left = (column / gridColumns * 100) + '%';
    preview.style.top = (row / gridRows * 100) + '%';

    // 미리보기 크기
    preview.style.width = (size.width / gridColumns * 100) + '%';
    preview.style.height = (size.height / gridRows * 100) + '%';

    // 미리보기 가구 표시
    preview.textContent = '';
    const emoji = document.createElement('span');
    emoji.textContent = selectedFurniture.emoji;
    if (rotated){
        emoji.style.transform = 'rotate(90deg)';
    }
    preview.appendChild(emoji);
    
    // 배치 가능 여부에 따라 색상 변경
    if (canPlace(column, row, size.width, size.height)){
        preview.style.backgroundColor = 'rgba(100, 180, 100, 0.4)';
        preview.style.borderColor = '#6a9b60';
        placementMessage.textContent = '배치 가능한 위치입니다.';
    }
    else {
        preview.style.backgroundColor = 'rgba(220, 80, 80, 0.4)';
        preview.style.borderColor = '#c65a5a';
        placementMessage.textContent = '배치할 수 없는 위치입니다.';
    }
}

// 배치할 가구 선택
function selectFurniture(item) {
    // 배치 요청 진행 중에는 선택 불가
    if (isPlacing) {
        return;
    }
    // 이미 설치한 아이템 검사
    if (item.area !== null){
        inventoryMessage.textContent = '이미 설치된 아이템입니다.';
        return;
    }
    // 집 내부 가구 및 장식품만 배치
    if (item.category !== 'furniture' && item.category !== 'decoration'){
        inventoryMessage.textContent = '아직 설치할 수 없는 상품입니다.';
        return;
    }

    // 배치 크기가 없는 상품 검사
    if (!item.width || !item.height){
        inventoryMessage.textContent = '배치할 수 없는 상품입니다.';
        return ;
    }
    // 실제 구매한 아이템 정보 사용
    selectedFurniture = {
        inventory_id : item.inventory_id,
        name: item.name,
        emoji: itemIcons[item.subcategory] || '📦',
        image_path: item.image_path,
        width: item.width,
        height: item.height
    };
    rotated = false;
    hoverCell = null;
    preview.style.display = 'none';
    
    // 보관함 닫고 집 내부 화면으로 이동
    inventoryModal.close();
    showInside();

    // 설치 취소 버튼 표시
    rotateFurnitureBtn.hidden = false;
    cancelPlacementBtn.hidden = false;
    // 설치 중 안내 메시지 표시
    placementMessage.hidden = false;
    placementMessage.textContent = selectedFurniture.name + '을(를) 배치할 위치를 선택하세요.';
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
    furniture.style.left = (column / gridColumns * 100) + '%';
    furniture.style.top = (row / gridRows * 100) + '%';

    // 가구 크기
    furniture.style.width = (width / gridColumns * 100) + '%';
    furniture.style.height = (height / gridRows * 100) + '%';

    // 설치된 가구 클릭 시 관리 화면 표시
    furniture.addEventListener('click', event => {
        // 다른 가구를 배치하는 중에는 관리 화면을 열지 않음
        if (selectedFurniture !== null || isPlacing){
            return;
        }
        event.stopPropagation();
        openFurnitureManager(item);
    });
    houseGrid.appendChild(furniture);

    // 가구가 차지한 칸 기록
    for (let r = row; r < row + height; r++) {
        for (let c = column; c < column + width; c++) {
            occupiedCells.push(r * gridColumns + c);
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
    // 기존 화면에 출력된 가구 제거
    houseGrid.querySelectorAll('.placed-furniture')
        .forEach(furniture => furniture.remove());
    // 기존 충돌 검사 데이터 초기화
    occupiedCells.length = 0;
    // 보관함 데이터 갱신
    inventoryProducts = data;

    // 집 내부에 설치된 가구 복원
    for (const item of inventoryProducts) {
        if (item.area === 'inside') {
            renderPlacedFurniture(item);
        }
    }
}

// 마우스가 움직이면 미리보기만 표시
houseGrid.addEventListener('mousemove', function(event){
    if (selectedFurniture === null){
        return;
    }
    const rect = houseGrid.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const column = Math.floor(x / (rect.width / gridColumns));
    const row = Math.floor(y / (rect.height / gridRows));
    if (column < 0 || column >= gridColumns || row < 0 || row >= gridRows){
        preview.style.display = 'none';
        hoverCell = null;
        return;
    }
    hoverCell = {column: column, row: row};
    updatePreview(column, row);
});

// 마우스가 격자 밖으로 나가면 미리보기 숨김
houseGrid.addEventListener('mouseleave', function(){
    hoverCell = null;
    preview.style.display = 'none';
});

// 격자를 클릭했을 때만 실제 가구 배치
houseGrid.addEventListener('click', async function(event) {
    if(selectedFurniture === null || isPlacing || isManaging){
        return;
    }
    const rect = houseGrid.getBoundingClientRect();

    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    const column = Math.floor(x/ (rect.width / gridColumns));
    const row = Math.floor(y/ (rect.height / gridRows));
    const size = getFurnitureSize();

    // 배치할 수 없다면 가구를 생성하지 않음
    if (!canPlace(column, row, size.width, size.height)){
        placementMessage.textContent = '배치할 수 없는 위치입니다.';
        return;
    }

    // 중복 요청 방지
    isPlacing = true;
    rotateFurnitureBtn.disabled = true;
    cancelPlacementBtn.disabled = true;
    let saved = false;

    try {
        // 서버에 배치 정보 전송
        const response = await fetch('/api/inventory/place', {
            method: movingFurniture !== null ? 'PUT' :'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`
            },
            body: JSON.stringify({
                inventory_id: selectedFurniture.inventory_id,
                area: 'inside',
                grid_x: column,
                grid_y: row,
                rotated: rotated ? 1 : 0
            })
        });
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.message);
        }
        saved = true;

        // DB에 저장된 실제 가구 상태 갱신
        await loadPlacedFurniture();
    } catch (error) {
        console.error('가구 배치 오류:', error);

        if (!saved){
            placementMessage.hidden = false;
            placementMessage.textContent = error.message;
        }
        else{
            alert('저장은 완료되었습니다. 화면을 새로고침 해주세요.');
        }
    } finally {
        isPlacing = false;
        rotateFurnitureBtn.disabled = false;
        cancelPlacementBtn.disabled = false;
        // DB 저장 성공 시 배치 모드 종료
        if (saved) {
            movingFurniture = null;
            cancelPlacement();
        }
    }
});

// 상점 관련 요소
const shopModal = document.getElementById('shopModal');
const shopBtn = document.getElementById('shopBtn');
const closeShopBtn = document.getElementById('closeShopBtn');
const shopItems = document.getElementById('shopItems');
const shopCategories = document.getElementById('shopCategories');
const shopMessage = document.getElementById('shopMessage');

let shopProducts = [];
let selectedCategory = 'all';
let isBuying = false;

// 상품 목록 조회
async function loadShopItems() {
    try {
        const response = await fetch('/api/items');

        if (!response.ok) {
            throw new Error('상품 조회 실패');
        }
        shopProducts = await response.json();
        renderShopItems();
    } catch (error) {
        console.error(error);
        shopMessage.textContent = '상품 목록을 불러오지 못했습니다.';
    }
}

// 상품 목록 화면 출력
function renderShopItems() {
    shopItems.innerHTML = '';
    const filteredProducts = shopProducts.filter(item => {
        if (selectedCategory === 'all') {
            return true;
        }
        // 정원 상품은 두 카테고리를 함께 표시
        if (selectedCategory === 'garden') {
            return item.category === 'yard' ||
                   item.category === 'outdoor';
        }
        return item.category === selectedCategory;
    });
    for (const item of filteredProducts) {
        const card = document.createElement('div');
        card.className = 'shop-card';
        const image = document.createElement('div');
        image.className = 'shop-item-image';

        // 상품 이미지가 등록되어 있는 경우
        if (item.image_path) {
            const img = document.createElement('img');
            img.src = item.image_path;
            img.alt = item.name;
            image.appendChild(img);
        } else {
            image.textContent = itemIcons[item.subcategory] || '📦';
        }

        const name = document.createElement('h4');
        name.textContent = item.name;

        const price = document.createElement('p');
        price.textContent = `${item.buy_price}G`;

        const buyBtn = document.createElement('button');
        buyBtn.textContent = '구매하기';

        // 아직 사용 기능이 구현되지 않은 상품
        const unsupported = item.width === null ||
                            item.height === null ||
                            (item.category !== 'furniture' &&
                                item.category !== 'decoration');
        if (unsupported) {
            buyBtn.textContent = '준비 중';
        }

        buyBtn.disabled = unsupported || isBuying;
        buyBtn.addEventListener('click', () => {
            buyShopItem(item.id);
        });
        card.append(image, name, price, buyBtn);
        shopItems.appendChild(card);
    }
}

// 상품 구매
async function buyShopItem(itemId) {
    // 구매 버튼 연속 클릭 방지
    if (isBuying) {
        return;
    }
    isBuying = true;
    renderShopItems();
    try {
        const response = await fetch('/api/shop/buy', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${accessToken}`
            },
            body: JSON.stringify({ itemId })
        });
        const data = await response.json();
        shopMessage.textContent = data.message;

        if (!response.ok) {
            return;
        }
        // 기존 사용자 정보 조회 함수 재사용
        await loadUser();
    } catch (error) {
        console.error(error);
        shopMessage.textContent = '구매 중 오류가 발생했습니다.';
    } finally {
        isBuying = false;
        renderShopItems();
    }
}

// 상점 열기
shopBtn.addEventListener('click', async () => {
    selectedCategory = 'all';
    shopMessage.textContent = '';
    // 카테고리 선택 상태 초기화
    shopCategories.querySelectorAll('button').forEach(btn=>{
        btn.classList.remove('active');
    })
    // 전체 카테고리 선택 표시
    shopCategories.querySelector('[data-category="all"]')
        .classList.add('active');
    shopModal.showModal();
    await loadShopItems();
});

// 상점 닫기
closeShopBtn.addEventListener('click', () => {
    shopModal.close();
});

// 상품 카테고리 선택
shopCategories.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) { 
        return;
    }
    selectedCategory = button.dataset.category;
    shopCategories.querySelectorAll('button').forEach(btn => {
        btn.classList.remove('active');
    });
    button.classList.add('active');
    renderShopItems();
});

// 보관함 관련 HTML 요소
const inventoryBtn = document.getElementById('inventoryBtn');
const inventoryModal = document.getElementById('inventoryModal');
const closeInventoryBtn = document.getElementById('closeInventoryBtn');
const inventoryItems = document.getElementById('inventoryItems');
const inventoryMessage = document.getElementById('inventoryMessage');
const inventoryCategories = document.getElementById('inventoryCategories');

// 구매한 아이템 목록 및 선택된 상태
let inventoryProducts = [];
let inventoryStatus = 'all';

// 사용자별 보관함 조회
async function loadInventoryItems(){
    try{
        const response = await fetch('/api/inventory', {
            headers: {
                Authorization: `Bearer ${accessToken}`
            }
        });

        const data = await response.json();

        if (!response.ok){
            throw new Error(data.message || '보관함 조회 실패');
        }
        inventoryProducts = data;
        renderInventoryItems();
    }catch(error){
        console.error('보관함 조회 오류:', error);
        inventoryMessage.textContent = error.message;
    }
}

// 보관함 아이템 출력
function renderInventoryItems(){
    inventoryItems.innerHTML = '';
    inventoryMessage.textContent = '';
    // 선택된 상태에 따라 아이템 분류
    const filteredItems = inventoryProducts.filter(item => {
        if (inventoryStatus === 'stored'){
            return item.area === null;
        }
        if (inventoryStatus === 'placed'){
            return item.area !== null;
        }
        return true;
    });

    // 표시할 아이템이 없는 경우
    if (filteredItems.length === 0){
        inventoryMessage.textContent = '해당 아이템이 없습니다.';
        return;
    }

    for (const item of filteredItems){
        // 상품 카드 생성
        const card = document.createElement('div');
        card.className = 'shop-card';

        // 상품 이미지
        const image = document.createElement('div');
        image.className = 'shop-item-image';

        if (item.image_path){
            const img = document.createElement('img');
            img.src = item.image_path;
            img.alt = item.name;
            image.appendChild(img);
        }else{
            image.textContent = itemIcons[item.subcategory] || '📦';
        }

        // 상품 이름
        const name = document.createElement('h4');
        name.textContent = item.name;
        // 설치 여부 확인
        const isPlaced = item.area !== null;
        // 설치 상태 표시
        const status = document.createElement('p');
        status.textContent = isPlaced ? '설치 완료' : '보관 중';
        // 설치 버튼
        const installBtn = document.createElement('button');

        installBtn.textContent = isPlaced ? '설치 완료' : '설치하기';
        // 이미 설치된 아이템은 중복 설치 방지
        installBtn.disabled = isPlaced;
        // 다음 단계에서 실제 배치 기능 연결
        installBtn.addEventListener('click', () => {
            // 판매 및 배치 요청 진행 중 검사
            if(isManaging || isPlacing){
                return;
            }
            cancelPlacement();
            selectFurniture(item);
        });

        // 판매 버튼
        const sellBtn = document.createElement('button');
        sellBtn.className = 'sell-btn';
        const price = Math.floor(item.buy_price / 2);
        sellBtn.textContent = `판매하기 (${price} G)`;

        sellBtn.addEventListener('click', () => {
            cancelPlacement();
            sellInventoryItem(item);
        });
        card.append(image, name, status, installBtn, sellBtn);
        inventoryItems.appendChild(card);
    }
}

// 보관함 열기
inventoryBtn.addEventListener('click', async () => {
    if (isPlacing || isManaging) {
        return;
    }
    // 진행 중인 설치 및 이동 취소
    cancelPlacement();

    inventoryStatus = 'all';
    inventoryItems.innerHTML = '';
    inventoryMessage.textContent = '';
    // 전체 카테고리를 기본으로 선택
    inventoryCategories.querySelectorAll('button').forEach(button => {
        button.classList.toggle(
            'active',
            button.dataset.status === 'all'
        );
    });
    inventoryModal.showModal();
    await loadInventoryItems();
});

// 보관함 닫기
closeInventoryBtn.addEventListener('click', () => {
    inventoryModal.close();
});

// 보관함 상태별 분류
inventoryCategories.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) {
        return;
    }
    inventoryStatus = button.dataset.status;
    inventoryCategories.querySelectorAll('button').forEach(btn => {
        btn.classList.toggle('active', btn === button);
    });
    renderInventoryItems();
});

// 가구 관리 기능
const furnitureModal = document.getElementById('furnitureModal');
const furnitureName = document.getElementById('furnitureName');
const furnitureImage = document.getElementById('furnitureImage');
const furnitureMessage = document.getElementById('furnitureMessage');

const closeFurnitureBtn = document.getElementById('closeFurnitureBtn');
const moveFurnitureBtn = document.getElementById('moveFurnitureBtn');
const storeFurnitureBtn = document.getElementById('storeFurnitureBtn');
const sellFurnitureBtn = document.getElementById('sellFurnitureBtn');

let managedFurniture = null;
let movingFurniture = null;
let isManaging = false;

// 설치된 가구 관리 화면 열기
function openFurnitureManager(item){
    if (selectedFurniture !== null || isPlacing || isManaging){
        return;
    }
    managedFurniture = item;
    furnitureName.textContent = item.name;
    furnitureMessage.textContent = '';
    furnitureImage.innerHTML = '';

    if (item.image_path){
        const img = document.createElement('img');
        img.src = item.image_path;
        img.alt = item.name;
        furnitureImage.appendChild(img);
    }else{
        furnitureImage.textContent =
            itemIcons[item.subcategory] || '📦';
    }
    const price = Math.floor(item.buy_price / 2);
    sellFurnitureBtn.textContent =
        `판매하기 (${price} G)`;
    furnitureModal.showModal();
}

// 현재 보관함 정보를 기준으로 집 내부 다시 출력
function redrawPlacedFurniture(excludedId = null){
    houseGrid.querySelectorAll('.placed-furniture')
        .forEach(furniture => furniture.remove());
    occupiedCells.length = 0;
    for (const item of inventoryProducts){
        if (item.area === 'inside' &&
            item.inventory_id !== excludedId){
            renderPlacedFurniture(item);
        }
    }
}

// 가구 위치 변경 시작
function startMovingFurniture(item){
    movingFurniture = item;
    
    // 이동할 가구만 화면 및 충돌 검사에서 제외
    redrawPlacedFurniture(item.inventory_id);
    selectedFurniture = {
        inventory_id: item.inventory_id,
        name: item.name,
        emoji: itemIcons[item.subcategory] || '📦',
        image_path: item.image_path,
        width: item.width,
        height: item.height
    };

    rotated = Boolean(item.rotated);
    hoverCell = null;
    preview.style.display = 'none';

    furnitureModal.close();
    showInside();

    rotateFurnitureBtn.hidden = false;
    cancelPlacementBtn.hidden = false;

    placementMessage.hidden = false;
    placementMessage.textContent = item.name + '의 새로운 위치를 선택하세요.';
}

// 가구 회수
async function storeFurniture(item){
    if (isManaging) {
        return;
    }
    // 게임 자체 확인 모달
    if (!await showConfirm(
        '가구 회수',
        `${item.name}을(를) 보관함으로 회수하시겠습니까?\n회수한 가구는 다시 설치할 수 있습니다.`,
        '회수하기'
    )){
        return;
    }
    isManaging = true;
    try{
        const response = await fetch(
            `/api/inventory/place/${item.inventory_id}`,
            {
                method: 'DELETE',
                headers: {
                    Authorization: `Bearer ${accessToken}`
                }
            }
        );
        const data = await response.json();
        if (!response.ok){
            throw new Error(data.message);
        }
        await loadPlacedFurniture();
        furnitureModal.close();
    }catch(error){
        furnitureMessage.textContent = error.message;
    }finally{
        isManaging = false;
    }
}

// 아이템 판매
async function sellInventoryItem(item){
    if (isManaging || isPlacing) return;
    const price = Math.floor(item.buy_price / 2);
    // 게임 자체 판매 확인 모달
    if (!await showConfirm(
        '아이템 판매',
        `${item.name}을(를) ${price} G에 판매하시겠습니까?\n판매한 아이템은 복구할 수 없습니다.`,
        '판매하기',
        true
    )){
        return;
    }

    isManaging = true;
    try{
        const response = await fetch('/api/inventory/sell', {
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

        // 서버에 저장된 상태 갱신
        await loadUser();
        await loadPlacedFurniture();
        if (furnitureModal.open){
            furnitureModal.close();
        }
        if (inventoryModal.open){
            renderInventoryItems();
            inventoryMessage.textContent = data.message;
        }
    }catch(error){
        if (furnitureModal.open){
            furnitureMessage.textContent = error.message;
        }else{
            inventoryMessage.textContent = error.message;
        }
    }finally{
        isManaging = false;
    }
}

// 가구 관리 버튼 이벤트
closeFurnitureBtn.addEventListener('click', () => {
    if (!isManaging){
        furnitureModal.close();
    }
});

moveFurnitureBtn.addEventListener('click', () => {
    if (!isManaging && managedFurniture){
        startMovingFurniture(managedFurniture);
    }
});

storeFurnitureBtn.addEventListener('click', () => {
    if (managedFurniture){
        storeFurniture(managedFurniture);
    }
});

sellFurnitureBtn.addEventListener('click', () => {
    if (managedFurniture){
        sellInventoryItem(managedFurniture);
    }
});

// 로그아웃
const logoutBtn = document.getElementById('logoutBtn');
logoutBtn.addEventListener('click', async() => {
    if (isPlacing || isManaging || isBuying) {
        return;
    }
    // 게임 자체 확인 모달
    if (!await showConfirm(
        '로그아웃',
        '로그아웃 하시겠습니까?\n저장된 가구와 아이템은 유지됩니다.',
        '로그아웃'
    )){
        return;
    }sToken = null;
    window.location.reload();
});

// 공통 확인 모달 
const confirmModal = document.getElementById('confirmModal');
const confirmTitle = document.getElementById('confirmTitle');
const confirmMessage = document.getElementById('confirmMessage');
const confirmOkBtn = document.getElementById('confirmOkBtn');
const confirmCancelBtn = document.getElementById('confirmCancelBtn');

// 공통 확인창
function showConfirm(title, message, buttonText, danger = false){
    return new Promise(resolve => {
        confirmTitle.textContent = title;
        confirmMessage.textContent = message;
        confirmOkBtn.textContent = buttonText;
        confirmOkBtn.classList.toggle('danger', danger);

        confirmOkBtn.onclick = () => {
            confirmModal.close();
            resolve(true);
        };

        confirmCancelBtn.onclick = () => {
            confirmModal.close();
            resolve(false);
        };

        // ESC 키를 누른 경우 취소 처리
        confirmModal.oncancel = event => {
            event.preventDefault();
            confirmModal.close();
            resolve(false);
        };
        confirmModal.showModal();
    });
}