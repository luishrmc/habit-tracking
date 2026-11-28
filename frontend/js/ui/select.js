const wrappers = new WeakMap();
const boundDocuments = new WeakSet();

function closeAllMenus(except = null, rootDoc = document) {
    rootDoc.querySelectorAll('.orbit-dropdown-menu').forEach(menu => {
        if (menu !== except) {
            menu.classList.add('hidden');
            const trigger = menu.previousElementSibling;
            if (trigger) trigger.setAttribute('aria-expanded', 'false');
        }
    });
}

export function syncCustomSelect(selectEl) {
    const wrapper = wrappers.get(selectEl);
    if (!wrapper) return;
    const trigger = wrapper.querySelector('.orbit-dropdown-trigger');
    const labelSpan = wrapper.querySelector('.orbit-dropdown-label');
    const menu = wrapper.querySelector('.orbit-dropdown-menu');

    const selectedOpt = selectEl.options[selectEl.selectedIndex] || selectEl.options[0];
    labelSpan.textContent = selectedOpt ? selectedOpt.textContent : 'Select...';
    trigger.disabled = selectEl.disabled;

    menu.innerHTML = '';
    Array.from(selectEl.options).forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.role = 'option';
        btn.className = 'orbit-dropdown-option';
        btn.dataset.value = opt.value;
        btn.dataset.index = String(idx);
        btn.setAttribute('aria-selected', opt.value === selectEl.value ? 'true' : 'false');
        btn.textContent = opt.textContent;
        btn.addEventListener('click', () => {
            selectEl.value = opt.value;
            selectEl.dispatchEvent(new Event('change', { bubbles: true }));
            syncCustomSelect(selectEl);
            closeAllMenus(null, selectEl.ownerDocument || document);
        });
        menu.appendChild(btn);
    });
}

function enhanceSelect(selectEl) {
    if (wrappers.has(selectEl)) {
        syncCustomSelect(selectEl);
        return;
    }

    selectEl.classList.add('hidden');
    const wrapper = document.createElement('div');
    wrapper.className = 'orbit-dropdown';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'orbit-dropdown-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.innerHTML = `
        <span class="orbit-dropdown-label truncate"></span>
        <span class="text-xs opacity-60 shrink-0">&#9662;</span>
    `;

    const menu = document.createElement('div');
    menu.className = 'orbit-dropdown-menu hidden';
    menu.setAttribute('role', 'listbox');

    trigger.addEventListener('click', event => {
        event.stopPropagation();
        const ownerDoc = trigger.ownerDocument || document;
        const isHidden = menu.classList.contains('hidden');
        closeAllMenus(menu, ownerDoc);
        menu.classList.toggle('hidden', !isHidden);
        trigger.setAttribute('aria-expanded', isHidden ? 'true' : 'false');
    });

    trigger.addEventListener('keydown', event => {
        const options = Array.from(menu.querySelectorAll('.orbit-dropdown-option'));
        if (options.length === 0) return;
        const currentIdx = options.findIndex(o => o.getAttribute('aria-selected') === 'true');
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const delta = event.key === 'ArrowDown' ? 1 : -1;
            const nextIdx = (currentIdx + delta + options.length) % options.length;
            options[nextIdx].click();
        } else if (event.key === 'Escape') {
            closeAllMenus(null, trigger.ownerDocument || document);
        }
    });

    wrapper.appendChild(trigger);
    wrapper.appendChild(menu);
    selectEl.parentNode.insertBefore(wrapper, selectEl.nextSibling);
    wrappers.set(selectEl, wrapper);

    const observer = new MutationObserver(() => syncCustomSelect(selectEl));
    observer.observe(selectEl, { childList: true, attributes: true, attributeFilter: ['disabled'] });
    selectEl.addEventListener('change', () => syncCustomSelect(selectEl));

    syncCustomSelect(selectEl);
}

export function bindCustomSelectDocument(rootDoc = document) {
    if (!rootDoc || boundDocuments.has(rootDoc)) return;
    boundDocuments.add(rootDoc);
    rootDoc.addEventListener('click', event => {
        if (!event.target.closest('.orbit-dropdown')) {
            closeAllMenus(null, rootDoc);
        }
    });
}

export function initCustomSelects(rootDoc = document) {
    rootDoc.querySelectorAll('select.orbit-select').forEach(enhanceSelect);
    bindCustomSelectDocument(rootDoc);
}
