// 캐릭터 안내 메시지 및 표정 관리
const guideMessages = {
    inside: {
        message: '우리 집에 온 걸 환영해! 마음에 드는 가구로 나만의 공간을 꾸며보자.',
        expression: 'basic'
    },
    garden: {
        message: '여기는 우리 집 마당이야! 씨앗을 심고 예쁜 정원을 만들어보자.',
        expression: 'happy'
    },
    shop: {
        message: '여기는 상점이야! 가구와 장식품, 씨앗 등 다양한 아이템을 구매할 수 있어.',
        expression: 'talking'
    },
    inventory: {
        message: '구매한 아이템은 여기에 보관돼! 원하는 아이템을 골라 설치해 보자.',
        expression: 'talking'
    },
    farm: {
        message: '어떤 씨앗을 심어볼까? 작물이 다 자라면 수확해서 코인을 벌 수 있어!',
        expression: 'happy'
    },
    furniture: {
        message: '설치한 아이템의 위치를 바꾸거나 보관함으로 회수할 수 있어.',
        expression: 'talking'
    },
    harvested: {
        message: '수확한 작물은 여기에서 판매할 수 있어! 시세는 5분마다 달라져.',
        expression: 'talking'
    }
};

// 안내창 요소 생성
function createCharacterGuide() {
    const guide = document.createElement('div');
    guide.className = 'character-guide';

    const content = document.createElement('div');
    content.className = 'character-guide-content';

    const name = document.createElement('strong');
    name.className = 'character-guide-name';

    const message = document.createElement('p');
    message.className = 'character-guide-message';
    message.setAttribute('aria-live', 'polite');

    const image = document.createElement('img');
    image.className = 'character-guide-image';
    image.alt = '나의 캐릭터';

    content.append(name, message);
    guide.append(content, image);

    return guide;
}

// 안내창 내용 및 캐릭터 표정 갱신
function renderCharacterGuide(
    guide,
    scene,
    customMessage = null,
    customExpression = null
) {
    if (!guide || !currentProfile) {
        return;
    }

    const data = guideMessages[scene];

    if (!data) {
        return;
    }

    guide.dataset.scene = scene;
    guide.querySelector('.character-guide-name')
        .textContent = currentProfile.nickname;
    guide.querySelector('.character-guide-message')
        .textContent = customMessage ?? data.message;
    guide.querySelector('.character-guide-image').src =
        getCharacterImage(
            currentProfile.character_type,
            customExpression ?? data.expression
        );
}

// 현재 집 내부 또는 마당 확인
function getHomeGuideScene() {
    const outside = document.getElementById('outside');
    // 실제 화면 표시 상태를 기준으로 판단
    return outside.style.display === 'none'
    ? 'inside' : 'garden';
}

// 게임 화면 안내창 갱신
function updateHomeGuide() {
    const guide = document.getElementById('homeCharacterGuide');

    renderCharacterGuide(guide, getHomeGuideScene());
}

// 프로필 변경 시 전체 캐릭터 안내창 갱신
function refreshCharacterGuides() {
    updateHomeGuide();

    document.querySelectorAll(
        '.character-guide[data-scene]'
    ).forEach(guide => {
        renderCharacterGuide(guide, guide.dataset.scene);
    });
}

// 특정 상황에서 안내 메시지 및 표정 변경
function showGuideMessage(
    scene,
    message,
    expression = 'happy'
) {
    const guides = document.querySelectorAll(
        `.character-guide[data-scene="${scene}"]`
    );
    guides.forEach(guide => {
        renderCharacterGuide(
            guide,
            scene,
            message,
            expression
        );
    });
}

// 모달 내부에 안내창 설치
function installModalGuide(modalId, scene) {
    const modal = document.getElementById(modalId);

    if (!modal) {
        return;
    }

    modal.classList.add('guided-modal');
    const body = document.createElement('div');
    body.className = 'guided-modal-body';

    // 기존 모달 내용은 스크롤 영역으로 이동
    while (modal.firstChild) {
        body.appendChild(modal.firstChild);
    }

    const guide = createCharacterGuide();
    guide.dataset.scene = scene;
    modal.append(body, guide);

    // 모달이 열릴 때 안내 메시지 갱신
    const observer = new MutationObserver(() => {
        if (modal.open) {
            renderCharacterGuide(guide, scene);
        }
    });
    observer.observe(modal, {
        attributes: true,
        attributeFilter: ['open']
    });
}

// 메인 화면 안내창 생성
const homeGuideContainer =
    document.getElementById('homeGuideContainer');
const homeGuide = createCharacterGuide();
homeGuide.id = 'homeCharacterGuide';
homeGuideContainer.appendChild(homeGuide);

// 각 화면에 안내창 설치
installModalGuide('shopModal', 'shop');
installModalGuide('inventoryModal', 'inventory');
installModalGuide('farmModal', 'farm');
installModalGuide('furnitureModal', 'furniture');

// 집 내부 및 마당 화면 변경 감지
const homeGuideObserver = new MutationObserver(() => {
    updateHomeGuide();
});

homeGuideObserver.observe(
    document.getElementById('outside'),
    {
        attributes: true,
        attributeFilter: ['hidden', 'style', 'class']
    }
);

// 보관함 카테고리별 안내 메시지 변경
document.getElementById('inventoryCategories')
    .addEventListener('click', function (event) {
        const button = event.target.closest('button[data-status]');
        if (!button) {
            return;
        }
        const guide = document.querySelector(
            '#inventoryModal .character-guide'
        );
        const scene = button.dataset.status === 'harvested'
            ? 'harvested' : 'inventory';
        renderCharacterGuide(guide, scene);
    });