// 추가: 농사 시스템 화면 및 동작

const farmModal = document.getElementById('farmModal');
const seedItems = document.getElementById('seedItems');
const farmMessage = document.getElementById('farmMessage');
const closeFarmBtn = document.getElementById('closeFarmBtn');
const managePlotBtn = document.getElementById('managePlotBtn');

let farmCrops = [];
let selectedPlot = null;
let selectedCropId = null;
let isFarming = false;

// 작물별 성장 단계 이미지 경로
function getCropImage(seedId, stage){
    return `/assets/crops/${seedId}/${stage}.png`;
}

// 농사 API 요청
async function farmRequest(url, method = 'GET', body = null) {
    const options = {
        method,
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`
        }
    };
    if (body !== null) {
        options.body = JSON.stringify(body);
    }
    const response = await fetch(url, options);
    const data = await response.json();
    if (!response.ok) {
        throw new Error(data.message || '농사 요청 실패');
    }

    return data;
}

// 재배 중인 작물 조회
async function loadFarmCrops() {
    farmCrops = await farmRequest('/api/farm/crops');
}

// 특정 밭에 심어진 작물 조회
function getPlotCrop(plotId) {
    return farmCrops.find(crop =>
        crop.plot_inventory_id === plotId
    );
}

// 작물 성장 진행률 계산
function getCropProgress(crop) {
    const duration = crop.ready_at - crop.planted_at;
    if (duration <= 0) {
        return 100;
    }
    return Math.max(0, Math.min(100,
        (Date.now() - crop.planted_at) / duration * 100
    ));
}

// 남은 성장 시간 계산
function formatCropTime(milliseconds) {
    const seconds = Math.max(
        0, Math.ceil(milliseconds / 1000)
    );
    const minutes = Math.floor(seconds / 60);
    const remaining = seconds % 60;

    return String(minutes).padStart(2, '0') + ':' +
        String(remaining).padStart(2, '0');
}

// 빈 밭 클릭 시 씨앗 선택 화면
function openFarmManager(plot) {
    if (isFarming || isManaging || isPlacing) {
        return;
    }
    selectedPlot = plot;
    selectedCropId = null;
    updateFarmVisuals();

    seedItems.replaceChildren();
    farmMessage.textContent = '';

    // 보관 중인 씨앗만 조회
    const seeds = inventoryProducts.filter(item =>
        item.category === 'seed' &&
        item.area === null
    );

    // 동일 씨앗 묶음 처리
    const groupedSeeds = new Map();
    for (const seed of seeds) {
        if (!groupedSeeds.has(seed.item_id)) {
            groupedSeeds.set(seed.item_id, []);
        }
        groupedSeeds.get(seed.item_id).push(seed);
    }

    for (const items of groupedSeeds.values()) {
        const seed = items[0];

        const card = document.createElement('div');
        card.className = 'seed-card';

        // 실제 씨앗 상품 이미지
        const image = document.createElement('img');
        image.className = 'seed-icon';
        image.src = seed.image_path ||
            getCropImage(seed.item_id, 'harvested');
        image.alt = seed.name;

        // 이모지 제거 및 이름 표시
        const name = document.createElement('span');

        name.textContent = `${seed.name} × ${items.length}`;

        const button = document.createElement('button');
        button.textContent = '심기';

        button.addEventListener('click', () => {
            plantSeed(plot, seed);
        });
        // 씨앗 이미지 함께 출력
        card.append(image, name, button);
        seedItems.appendChild(card);
    }

    if (seeds.length === 0) {
        farmMessage.textContent =
            '보유한 씨앗이 없습니다. 상점에서 구매해주세요.';
    }
    farmModal.showModal();
}

// 씨앗 심기
async function plantSeed(plot, seed) {
    if (isFarming) {
        return;
    }
    isFarming = true;
    try {
        await farmRequest('/api/farm/plant', 'POST', {
            plot_id: plot.inventory_id,
            seed_id: seed.inventory_id
        });
        farmModal.close();
        // 최신 보관함 및 재배 정보 불러오기
        await loadPlacedFurniture();

    } catch (error) {
        if (farmModal.open) {
            farmMessage.textContent = error.message;
        } else {
            alert(error.message);
        }
    } finally {
        isFarming = false;
    }
}

// 밭 클릭 시 재배 여부에 따른 동작
function handlePlotClick(plot) {
    if (isFarming || isManaging || isPlacing) {
        return;
    }
    const crop = getPlotCrop(plot.inventory_id);

    // 빈 밭이면 씨앗 심기 화면
    if (!crop) {
        openFarmManager(plot);
        return;
    }
    // 재배 중이면 해당 작물의 성장 정보만 표시
    selectedCropId = selectedCropId === crop.id
        ? null : crop.id;
    updateFarmVisuals();
}

// 작물 수확
async function harvestCrop(crop) {
    if (isFarming) {
        return;
    }
    isFarming = true;
    try {
        await farmRequest('/api/farm/harvest', 'POST', {
            plot_id: crop.plot_inventory_id,
            crop_id: crop.id
        });
        selectedCropId = null;
        // 수확 후 빈 밭으로 복원
        await loadPlacedFurniture();

        // 수확 성공 시 캐릭터 안내 및 표정 변경
        showGuideMessage(
            'garden', '오! 작물을 수확했어. 보관함에서 판매할 수 있어!', 'happy'
        );
    } catch (error) {
        alert(error.message);
    } finally {
        isFarming = false;
    }
}

// 작물 성장 상태 및 표시창 갱신
function updateFarmVisuals() {
    // 기존 성장 표시창 제거
    document.querySelectorAll('.crop-tooltip')
        .forEach(element => element.remove());
    for (const crop of farmCrops) {
        const plot = document.querySelector(
            `.placed-furniture[data-inventory-id="${crop.plot_inventory_id}"]`
        );
        if (!plot) {
            continue;
        }
        const progress = getCropProgress(crop);

        // 성장 단계 결정
        let stage = 'sprout';
        if (progress >= 100){
            stage = 'mature';
        }
        else if (progress >= 50){
            stage = 'growing';
        }

        // 작물 이미지 요소
        let visual = plot.querySelector('.crop-visual');

        if (visual && visual.tagName !== 'IMG') {
            visual.remove();
            visual = null;
        }

        if (!visual) {
            visual = document.createElement('img');
            visual.className = 'crop-visual';
            visual.alt = crop.name;
            plot.appendChild(visual);
        }

        const imagePath = getCropImage(crop.seed_item_id, stage);

        // 성장 단계가 변경된 경우에만 이미지 갱신
        if (visual.getAttribute('src') !== imagePath){
            visual.src = imagePath;
        }

        // 선택한 작물에만 성장 표시창 생성
        if (selectedCropId !== crop.id ||
            selectedFurniture !== null){
            continue;
        }

        const tooltip = document.createElement('div');
        tooltip.className = 'crop-tooltip';

        const name = document.createElement('div');
        name.className = 'crop-tooltip-name';
        name.textContent = crop.name.replace(' 씨앗', '');

        const progressBar = document.createElement('div');
        progressBar.className = 'crop-progress';

        const progressFill = document.createElement('div');
        progressFill.className = 'crop-progress-fill';
        progressFill.style.width = progress + '%';

        progressBar.appendChild(progressFill);

        const time = document.createElement('div');
        time.className = 'crop-time';

        time.textContent = progress >= 100
            ? '성장 완료!'
            : formatCropTime(crop.ready_at - Date.now()) +
                ` · ${Math.floor(progress)}%`;

        tooltip.append(name, progressBar, time);

        // 성장 완료 시에만 수확 버튼 표시
        if (progress >= 100) {
            const harvestBtn = document.createElement('button');
            harvestBtn.textContent = '수확하기';
            harvestBtn.className = 'harvest-btn';

            harvestBtn.addEventListener('click', event => {
                event.stopPropagation();
                harvestCrop(crop);
            });
            tooltip.appendChild(harvestBtn);
        }
        tooltip.addEventListener('click', event => {
            event.stopPropagation();
        });

        // 표시창은 격자 밖으로 나와도 잘리지 않도록
        document.body.appendChild(tooltip);
        const rect = plot.getBoundingClientRect();
        const tooltipRect = tooltip.getBoundingClientRect();
        tooltip.style.left = Math.max(4, Math.min(
            window.innerWidth - tooltipRect.width - 4,
            rect.left + rect.width / 2 - tooltipRect.width / 2
        )) + 'px';

        tooltip.style.top = Math.max(
            4, rect.top - tooltipRect.height - 8
        ) + 'px';
    }
}

// 씨앗 선택 모달 닫기
closeFarmBtn.addEventListener('click', () => {
    if (!isFarming) {
        farmModal.close();
    }
});

// 기존 밭 관리 기능 연결
managePlotBtn.addEventListener('click', () => {
    if (!selectedPlot || isFarming) {
        return;
    }

    farmModal.close();
    openFurnitureManager(selectedPlot);
});
// 빈 공간 클릭 시 성장 표시창 닫기
document.addEventListener('click', () => {
    selectedCropId = null;
    updateFarmVisuals();
});

// 스크롤 및 화면 크기 변경 시 표시창 닫기
window.addEventListener('scroll', () => {
    selectedCropId = null;
    updateFarmVisuals();
});
window.addEventListener('resize', () => {
    selectedCropId = null;
    updateFarmVisuals();
});

// 1초마다 작물 성장 상태 갱신
setInterval(updateFarmVisuals, 1000);

const marketCountdown =
    document.getElementById('marketCountdown');

let harvestedProducts = [];
let marketPeriod = null;
let marketNextUpdate = 0;
let isLoadingMarket = false;
let isSellingCrop = false;

// 현재 수확 작물 화면인지 확인
function isHarvestedView() {
    return inventoryModal.open &&
        inventoryStatus === 'harvested';
}
// 수확 작물 및 현재 시세 조회
async function loadHarvestedCrops() {
    if (isLoadingMarket) {
        return;
    }

    isLoadingMarket = true;

    try {
        const data = await farmRequest('/api/farm/market');

        harvestedProducts = data.crops;
        marketPeriod = data.market_period;
        marketNextUpdate = data.next_update;

        // 조회 중 다른 분류로 이동한 경우
        if (!isHarvestedView()) {
            return;
        }
        renderHarvestedCrops();
        updateMarketCountdown();

    } catch (error) {
        if (isHarvestedView()) {
            inventoryMessage.textContent = error.message;
        }
    } finally {
        isLoadingMarket = false;
    }
}

// 수확 작물 보관함 출력
function renderHarvestedCrops() {
    if (!isHarvestedView()) {
        return;
    }

    inventoryItems.replaceChildren();
    inventoryMessage.textContent = '';
    marketCountdown.hidden = false;

    // 보유 수량이 1개 이상인 작물만 표시
    const crops = harvestedProducts.filter(
        crop => crop.quantity > 0 );

    for (const crop of crops) {
        const card = document.createElement('div');
        card.className = 'shop-card';

        // 작물 이미지
        const image = document.createElement('div');
        image.className = 'shop-item-image';

        // 이모지 대신 수확 작물 PNG 표시
        const cropImage = document.createElement('img');
        cropImage.src =
            getCropImage(crop.seed_item_id, 'harvested');

        cropImage.alt = crop.name;

        image.appendChild(cropImage);

        // 보유 수량
        const quantity = document.createElement('span');
        quantity.className = 'inventory-quantity';
        quantity.textContent = `× ${crop.quantity}`;

        image.appendChild(quantity);

        // 작물 이름
        const name = document.createElement('h4');
        name.textContent = crop.name;

        // 기본 판매가
        const basePrice = document.createElement('p');
        basePrice.className = 'crop-base-price';

        basePrice.textContent = `기본 판매가: ${crop.sell_price} G`;

        // 현재 시세
        const price = document.createElement('p');
        price.className = 'crop-market-price';

        price.textContent = `${crop.market_price} G`;

        // 기본 판매가 대비 등락률
        const rate = Math.round(
            (crop.market_price / crop.sell_price - 1) * 100 );

        const change = document.createElement('p');

        change.className =
            rate > 0 ? 'market-up'
            : rate < 0 ? 'market-down'
            : 'market-flat';

        change.textContent =
            rate > 0 ? `▲ ${rate}%`
            : rate < 0 ? `▼ ${Math.abs(rate)}%`
            : '기본가와 동일';

        // 1개 판매 버튼
        const sellOneBtn = document.createElement('button');
        sellOneBtn.className = 'crop-sell-one';

        sellOneBtn.textContent = `1개 판매 (${crop.market_price} G)`;
        sellOneBtn.disabled = isSellingCrop;

        sellOneBtn.addEventListener('click', () => {
            sellHarvestedCrop(crop, 1);
        });

        // 전체 판매 버튼
        const sellAllBtn = document.createElement('button');
        sellAllBtn.className = 'sell-btn';

        const total = crop.quantity * crop.market_price;

        sellAllBtn.textContent = `전체 판매 (${total} G)`;
        sellAllBtn.disabled = isSellingCrop;
        sellAllBtn.addEventListener('click', () => {
            sellHarvestedCrop(crop, crop.quantity);
        });

        card.append( image, name, basePrice, price,
            change, sellOneBtn, sellAllBtn );

        inventoryItems.appendChild(card);
    }
    if (crops.length === 0) {
        inventoryMessage.textContent =
            '수확한 작물이 없습니다. 정원에서 작물을 수확해보세요!';
    }
}

// 작물 판매
async function sellHarvestedCrop(crop, quantity) {
    if (isSellingCrop || isLoadingMarket ||
        !isHarvestedView()) {
        return;
    }

    // 사용자가 확인한 시세 정보 저장
    const confirmedPeriod = marketPeriod;
    const total = crop.market_price * quantity;
    isSellingCrop = true;

    try {
        // 판매 확인 모달
        const confirmed = await showConfirm(
            '작물 판매',
            `${crop.name} ${quantity}개를 판매하시겠습니까?\n` +
            `개당 판매가: ${crop.market_price} G\n` +
            `총 획득 코인: ${total} G`,
            '판매하기'
        );

        if (!confirmed) {
            return;
        }

        // 서버에 판매 요청
        const result = await farmRequest(
            '/api/farm/sell',
            'POST',
            {
                seed_item_id: crop.seed_item_id,
                quantity: quantity,
                market_period: confirmedPeriod
            }
        );

        // 코인 정보 갱신
        document.getElementById('user-coins')
            .textContent = result.coins;

        // 최신 작물 보유 수량 및 시세 조회
        await loadHarvestedCrops();

        if (isHarvestedView()) {
            inventoryMessage.textContent =
                `${crop.name} ${quantity}개 판매 완료! ` +
                `+${result.earned} G`;
        }

        showGuideMessage(
            'harvested', `작물을 판매해서 ${result.earned} G를 벌었어!`, 'happy'
        )
    } catch (error) {
        // 시세 변경 또는 수량 오류 발생 시 최신 정보 조회
        await loadHarvestedCrops();
        if (isHarvestedView()) {
            inventoryMessage.textContent = error.message;
        }

    } finally {
        isSellingCrop = false;
        // 판매 버튼 다시 활성화
        if (isHarvestedView()) {
            inventoryItems.querySelectorAll('button')
                .forEach(button => {
                    button.disabled = false;
                });
        }
    }
}

// 다음 시세 변경까지 남은 시간
function updateMarketCountdown() {
    if (!isHarvestedView()) {
        marketCountdown.hidden = true;
        return;
    }

    marketCountdown.hidden = false;
    const remaining = marketNextUpdate - Date.now();

    if (remaining <= 0) {
        marketCountdown.textContent =
            '새로운 시세를 불러오는 중입니다.';

        if (!isLoadingMarket && !isSellingCrop) {
            loadHarvestedCrops();
        }
        return;
    }
    marketCountdown.textContent =
        '다음 시세 변경까지 ' +
        formatCropTime(remaining);
}

// 판매 진행 중 ESC를 통한 보관함 닫기 방지
inventoryModal.addEventListener('cancel', event => {
    if (isSellingCrop) {
        event.preventDefault();
    }
});

// 1초마다 시세 변경까지 남은 시간 갱신
setInterval(updateMarketCountdown, 1000);