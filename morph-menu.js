const template = document.createElement('template');
template.innerHTML = `
  <div class="menu-slot">
    <div class="popover">
      <div class="morph">
        <button class="trigger" type="button" aria-expanded="false">
          <span class="trigger-label">
            <svg class="menu-icon" aria-hidden="true"><use/></svg><span class="trigger-text"></span>
          </span>
          <svg class="menu-icon chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <div class="panel" role="group" inert></div>
      </div>
    </div>
  </div>`;

function centeredInset(start, anchor, panel, limit) {
  const spare = Math.max(0, panel - anchor);
  const min = Math.max(0, start + panel - Math.max(limit, start + anchor));
  const max = Math.min(spare, start - Math.min(8, start));
  return min <= max ? Math.max(min, Math.min(spare / 2, max)) : spare / 2;
}

export function createMorphChoice({ id, name, label, options, value = options[0][0] }) {
  const field = document.createElement('div');
  field.className = 'choice-field';
  field.innerHTML = `
    <span class="choice-label"></span>
    <div class="choice">
      <div class="morph">
        <button class="trigger choice-trigger" type="button" aria-expanded="false"><span class="choice-value"></span></button>
        <div class="panel choice-panel" role="group" inert></div>
      </div>
    </div>`;
  const title = field.querySelector('.choice-label');
  const trigger = field.querySelector('.trigger');
  const caption = field.querySelector('.choice-value');
  const panel = field.querySelector('.choice-panel');
  title.id = `${id}-label`;
  title.textContent = label;
  caption.id = `${id}-value`;
  panel.id = `${id}-panel`;
  trigger.setAttribute('aria-labelledby', `${title.id} ${caption.id}`);
  trigger.setAttribute('aria-controls', panel.id);
  panel.setAttribute('aria-labelledby', title.id);
  trigger.append(template.content.querySelector('.chevron').cloneNode(true));
  field.querySelector('.choice').style.setProperty('--choice-rows', options.length);

  options.forEach(([optionValue, text], index) => {
    const row = document.createElement('label');
    row.className = 'option';
    row.style.setProperty('--choice-index', index);
    row.innerHTML = '<input type="radio"><span class="choice-caption"></span>';
    const input = row.firstElementChild;
    input.name = name;
    input.value = optionValue;
    input.defaultChecked = optionValue === value;
    row.lastElementChild.textContent = text;
    panel.append(row);
  });
  syncMorphChoices(field);
  return field;
}

export function syncMorphChoices(root) {
  for (const choice of root.querySelectorAll('.choice')) {
    const caption = choice.querySelector('input:checked + .choice-caption');
    choice.querySelector('.choice-value').textContent = caption?.textContent ?? '';
  }
}

// Pair with morph-menu.css. Each item supplies its id, label, SVG symbol URL
// and a node or fragment for its options. The group owns all trigger motion.
export function mountMorphMenus(group, items, {
  viewportBottom = () => document.documentElement.clientHeight,
  isSuspended = () => false
} = {}) {
  group.classList.add('tool-menus');
  const popovers = items.map(({ id, label, icon, content }) => {
    const slot = template.content.firstElementChild.cloneNode(true);
    const trigger = slot.querySelector('.trigger');
    const panel = slot.querySelector('.panel');
    trigger.id = `${id}-trigger`;
    panel.id = `${id}-panel`;
    trigger.setAttribute('aria-controls', panel.id);
    panel.setAttribute('aria-labelledby', trigger.id);
    trigger.querySelector('.trigger-text').textContent = label;
    trigger.querySelector('use').setAttribute('href', icon);
    panel.append(content);
    group.append(slot);
    return slot.firstElementChild;
  });

  function position(menu) {
    const anchor = menu.parentElement.getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    if (!anchor.width || !box.height) return;
    const x = `${centeredInset(anchor.x, anchor.width, box.width, document.documentElement.clientWidth - 8)}px`;
    const y = `${centeredInset(anchor.y, anchor.height, box.height, viewportBottom() - 8)}px`;
    if (menu.style.getPropertyValue('--anchor-x') === x && menu.style.getPropertyValue('--anchor-y') === y) return;
    menu.dataset.positioning = '';
    menu.style.setProperty('--anchor-x', x);
    menu.style.setProperty('--anchor-y', y);
    getComputedStyle(menu.firstElementChild).clipPath;
    delete menu.dataset.positioning;
  }

  const observer = new ResizeObserver(entries => {
    for (const entry of entries) position(entry.target);
  });
  for (const menu of popovers) observer.observe(menu);
  window.addEventListener('resize', () => popovers.forEach(position));

  return bindMorphControls(group, { position, isSuspended });
}

export function bindMorphControls(group, { position = () => {}, isSuspended = () => false } = {}) {
  const expanded = () => [...group.querySelectorAll('.trigger[aria-expanded="true"]')].reverse();
  function setExpanded(trigger, open) {
    const panel = trigger.nextElementSibling;
    const menu = trigger.parentElement.parentElement;
    if (open && menu.matches('.popover')) position(menu);
    if (!open && panel.contains(document.activeElement)) trigger.focus({ preventScroll: true });
    trigger.setAttribute('aria-expanded', String(open));
    panel.inert = !open;
  }
  function triggerForOption(target) {
    if (!group.contains(target) || !target.matches('.panel input[type="radio"]')) return null;
    return target.closest('.morph').querySelector(':scope > .trigger');
  }

  group.addEventListener('change', event => {
    if (event.target.matches('.choice-panel input')) syncMorphChoices(group);
  });
  document.addEventListener('click', event => {
    if (isSuspended()) return;
    for (const trigger of expanded()) {
      if (!trigger.parentElement.contains(event.target)) setExpanded(trigger, false);
    }
    const trigger = event.target.closest('.trigger');
    if (trigger && group.contains(trigger)) {
      setExpanded(trigger, trigger.getAttribute('aria-expanded') === 'false');
    } else if (event.detail) {
      const owner = triggerForOption(event.target);
      if (owner) setExpanded(owner, false);
    }
  });
  document.addEventListener('keydown', event => {
    if (isSuspended() || event.defaultPrevented) return;
    if (event.key === 'Escape') {
      const trigger = expanded()[0];
      if (!trigger) return;
      event.preventDefault();
      setExpanded(trigger, false);
    } else if (event.key === 'Enter') {
      const trigger = triggerForOption(event.target);
      if (!trigger) return;
      event.preventDefault();
      event.target.click();
      setExpanded(trigger, false);
    }
  });

  let pressed;
  function clearPress() {
    pressed?.removeAttribute('data-menu-pressed');
    pressed = null;
  }
  group.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.pointerType !== 'touch') return;
    clearPress();
    pressed = event.target.closest('.trigger:enabled, .option:not(:has(input:disabled))');
    pressed?.setAttribute('data-menu-pressed', '');
  });
  for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, clearPress);

  return () => {
    const triggers = expanded();
    triggers.forEach(trigger => setExpanded(trigger, false));
    return triggers.length > 0;
  };
}
