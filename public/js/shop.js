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
        const unsupported = getItemArea(item) === null && 
            !isDesignItem(item) && item.category !== 'seed';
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
            if (data.message === '코인이 부족합니다.') {
                showGuideMessage(
                    'shop',
                    '앗! 코인이 부족해. 농작물을 판매해서 코인을 모아 보자!',
                    'talking'
                );
            } else {
                showGuideMessage(
                    'shop',
                    data.message || '구매하지 못했어. 다시 확인해 보자!',
                    'talking'
                );
            }
            return;
        }
        // 기존 사용자 정보 조회 함수 재사용
        await loadUser();

        // 상품 구매 후 최신 보관함 정보 갱신
        await loadInventoryItems();

        // 구매 성공 시 캐릭터 안내 및 표정 변경
        showGuideMessage(
            'shop', '구매 완료! 보관함에서 새로운 아이템을 확인해 보자!', 'happy'
        );
    } catch (error) {
        console.error(error);
        shopMessage.textContent = '구매 중 오류가 발생했습니다.';
        // 통신 및 처리 오류 발생 시 안내 메시지 변경
        showGuideMessage(
            'shop',
            '문제가 발생했어. 잠시 후 다시 시도해 줘!',
            'basic'
        );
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
