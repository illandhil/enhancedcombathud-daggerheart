import { MODULE_ID } from "./main.js";
import {
  rollCharacterTrait,
  rollAdversaryReaction,
  rollCompanionAttack,
  dlog,
  hasActions,
  makeItemAction,
  formatCost,
  makeCategory,
  pushStatBlock,
} from "./utils.js";

export function initConfig() {
  Hooks.on("argonInit", (CoreHUD) => {
    const ARGON = CoreHUD.ARGON;

    if (!ARGON) {
      return ui.notifications.error(
        "Argon - Daggerheart | Could not find CONFIG.ARGON."
      );
    }

  // Subclass display follows the actor's active subclass.featureState (no global override).
  // Uses shared dlog from utils.js for debug logging.

  // Argon component classes
    const ItemButton = ARGON.MAIN.BUTTONS.ItemButton;
    const ButtonPanelButton = ARGON.MAIN.BUTTONS.ButtonPanelButton;
    const AccordionPanel = ARGON.MAIN.BUTTON_PANELS.ACCORDION.AccordionPanel;
    const AccordionPanelCategory = ARGON.MAIN.BUTTON_PANELS.ACCORDION.AccordionPanelCategory;

  // =============================================================
  // Helpers (moved to utils.js where appropriate)
  // =============================================================

  function addButtonsToCategory(categories, categoryKey, item, actions, meta) {
      if (actions.length === 0) {
        actions = [
          {
            name: item.name,
            img: item.img,
            actionType: "passive",
            execute: () => {},
          },
        ];
      }

    for (const action of actions) {
        if (!action.actionType) action.actionType = "passive";

  const btn = new DaggerheartActionButton({ item, action });
  // attach featureType metadata when provided (used for ordering subclass buttons)
  if (meta && meta.featureType) btn.featureType = meta.featureType;
  dlog('debugActions', 'addButtonsToCategory created', { item: item.name, action: action.name, type: action.actionType });
        btn.cssClasses = ["daggerheart-action", `daggerheart-${action.actionType}`];

  // Tooltips use Argon's Tooltip API; don't set data-* attributes here.

        if (action.actionType === "passive") {
          btn.cssClasses.push("daggerheart-passive");
          // Respect user setting to show/hide passive actions
          const showPassive = game.settings.get(MODULE_ID, 'showPassiveActions');
          if (showPassive) categories[categoryKey].passiveButtons.push(btn);
        } else {
          categories[categoryKey].buttons.push(btn);
        }
      }
    }

    function pushStatBlock(statBlocks, labelKey, id, value, max = null) {
      const text = max !== null ? `${value ?? 0} / ${max ?? 0}` : `${value ?? 0}`;
      statBlocks.push([
        { text: game.i18n.localize(labelKey), id },
        { text, id: `${id}-value` },
      ]);
    }

    // =============================================================
    // Components
    // =============================================================

  // No-op Argon component.
    class DummyComponent extends ARGON.CORE.ArgonComponent {
      async render() {
        this.element.classList.add("hidden");
        return this.element;
      }
    }

  // Multi-span button for the traits drawer.
    class DaggerheartDrawerButton {
      constructor(buttonData, id) {
        this.buttonData = buttonData;
        this.id = id;
        this.element = document.createElement("button");
        this.element.classList.add("dh-drawer-button");
      }

      async render() {
        this.element.innerHTML = "";
        for (const data of this.buttonData) {
          const span = document.createElement("span");
          span.textContent = data.label || "";
          if (data.style) span.style = data.style;
          this.element.appendChild(span);

          if (data.onClick) {
            this.element.style.cursor = "pointer";
            this.element.addEventListener("click", data.onClick);
          }
        }
        return this.element;
      }

      setGrid(gridCols) {
        this.element.style.display = "grid";
        this.element.style.gridTemplateColumns = gridCols || "1fr";
      }

      setAlign(alignArr) {
        const spans = this.element.querySelectorAll("span");
        spans.forEach((span, idx) => {
          span.style.textAlign = alignArr?.[idx] || "left";
        });
      }
    }

  // Traits drawer panel (two-column layout).
    class DaggerheartTraitsPanel extends ARGON.DRAWER.DrawerPanel {
      get classes() {
        return this.actor?.type === "character" ? super.classes : [...super.classes, "dh-no-traits"];
      }

      get title() {
        if (this.actor?.type === "adversary") {
          return game.i18n.localize("enhancedcombathud-daggerheart.hud.traits.adversary");
        } else if (this.actor?.type === "companion") {
          return game.i18n.localize("enhancedcombathud-daggerheart.hud.traits.companion");
        }
        // The compact bar only has room for a short tab
        if (ui.ARGON.isFantasy) return game.i18n.localize("enhancedcombathud-daggerheart.hud.traits.short");
        return game.i18n.localize("enhancedcombathud-daggerheart.hud.traits.character");
      }

      get categories() {
        if (!this.actor || this.actor.type === "adversary" || this.actor.type === "companion") return [];
        if (!this.actor?.system?.traits || !this.actor?.system?.experiences) return [];

        const traits = this.actor.system.traits;

        const buttons = Object.entries(traits).map(([key, val]) =>
          new DaggerheartDrawerButton(
            [
              {
                label: key.charAt(0).toUpperCase() + key.slice(1),
                onClick: (event) => rollCharacterTrait(this.actor, key, event),
              },
              { label: val.value.toString() },
            ],
            key
          )
        );

        return [
          {
            title: this.title,
            categories: [
              {
                gridCols: "2fr 1fr",
                captions: [
                  { label: game.i18n.localize("enhancedcombathud-daggerheart.hud.traits.trait"), align: "center" },
                  { label: game.i18n.localize("enhancedcombathud-daggerheart.hud.traits.value"), align: "center" },
                ],
                buttons: buttons,
              },
            ],
          },
        ];
      }

      static get defaultOptions() {
        return foundry.utils.mergeObject(super.defaultOptions, {
          template: "modules/enhancedcombathud-daggerheart/templates/traits-drawer.hbs",
          id: "daggerheart-traits-drawer",
          title: game.i18n.localize("enhancedcombathud-daggerheart.hud.traits.character"),
          classes: ["daggerheart", "drawer", "traits"],
          width: 300,
          height: "auto",
          resizable: true,
        });
      }
    }

  // Button HUD for rests and quick rolls.
    class DaggerheartButtonHud extends ARGON.ButtonHud {
      async _getButtons() {
        if (!this.actor) return [];

        if (this.actor.type === "adversary") {
          return [
            {
              label: game.i18n.localize("enhancedcombathud-daggerheart.hud.buttonhud.reactionRoll"),
              onClick: (e) => this._onReactionRoll(e),
              icon: "fas fa-dice",
            },
          ];
        } else if (this.actor.type === "companion") {
          return [
            {
              label: game.i18n.localize("enhancedcombathud-daggerheart.hud.buttonhud.attackRoll"),
              onClick: (e) => this._onCompanionAttackRoll(e),
              icon: "fas fa-dice",
            },
          ];
        } else {
          return [
            {
              label: game.i18n.localize("enhancedcombathud-daggerheart.hud.buttonhud.longRest"),
              onClick: (e) => this._onLongRest(e),
              icon: "fas fa-bed",
            },
            {
              label: game.i18n.localize("enhancedcombathud-daggerheart.hud.buttonhud.shortRest"),
              onClick: (e) => this._onShortRest(e),
              icon: "fas fa-coffee",
            },
          ];
        }
      }

      _onReactionRoll(e) {
        e?.preventDefault();
        rollAdversaryReaction(this.actor, e);
      }
      _onCompanionAttackRoll(e) {
        e?.preventDefault();
        rollCompanionAttack(this.actor);
      }
      _onLongRest(e) {
        e?.preventDefault();
        new game.system.api.applications.dialogs.Downtime(this.actor, false).render({ force: true });
      }
      _onShortRest(e) {
        e?.preventDefault();
        new game.system.api.applications.dialogs.Downtime(this.actor, true).render({ force: true });
      }
    }

    // Portrait stats panel.
    class DaggerheartPortraitPanel extends ARGON.PORTRAIT.PortraitPanel {
      // The token's bars, which Argon's compact style (internally "fantasy") draws next to the portrait.
      get _tokenBars() {
        const token = this.token?.document ?? this.token;
        return ["bar1", "bar2"].map((name) => ({ name, attribute: token?.getBarAttribute?.(name)?.attribute }));
      }

      // Argon drops the first stat block whose numbers equal a bar's, so Hope 0 / 6 could vanish instead of
      // Stress 0 / 6. Putting the blocks the bars stand for first makes it drop the right ones.
      _sortForBars(statBlocks) {
        const ids = { "resources.hitPoints": "hp", "resources.stress": "stress", "resources.hope": "hope", "resources.armor": "armor" };
        const order = this._tokenBars.map((bar) => ids[bar.attribute]);
        const rank = (block) => {
          const index = order.indexOf(block[0].id);
          return index === -1 ? order.length : index;
        };
        return statBlocks.sort((a, b) => rank(a) - rank(b));
      }

      // Name the compact bars, and warn when marked HP or Stress is nearly full instead of nearly empty.
      _decorateBars(el) {
        for (const { name, attribute } of this._tokenBars) {
          const bar = el.querySelector(`.ech-resource-bar.ech-${name}`);
          const resource = attribute && foundry.utils.getProperty(this.actor.system, attribute);
          if (!bar || !resource) continue;
          if (resource.label) bar.dataset.tooltip = game.i18n.localize(resource.label);
          if (resource.isReversed && name === "bar1") bar.classList.toggle("ech-bar-low", resource.value / resource.max >= 2 / 3);
        }
      }

      async getStatBlocks() {
        const actor = this.actor;
        if (!actor || actor.type === "environment") return [];

        const statBlocks = [];
        const system = actor.system;

        if (actor.type === "character") {
          const hp = system.resources?.hitPoints;
          const evasion = system.evasion ?? 0;
          const hope = system.resources?.hope;
          const stress = system.resources?.stress;
          const armor = system.armorScore;

          if (hp) pushStatBlock(statBlocks, "enhancedcombathud-daggerheart.hud.portrait.hp", "hp", hp.value, hp.max);
          if (hope) pushStatBlock(statBlocks, "enhancedcombathud-daggerheart.hud.portrait.hope", "hope", hope.value, hope.max);
          if (stress) pushStatBlock(statBlocks, "enhancedcombathud-daggerheart.hud.portrait.stress", "stress", stress.value, stress.max);
          if (armor?.max > 0) pushStatBlock(statBlocks, "enhancedcombathud-daggerheart.hud.portrait.armor", "armor", armor.value, armor.max);
          if (evasion) pushStatBlock(statBlocks, "enhancedcombathud-daggerheart.hud.portrait.evasion", "evasion", evasion);
          // Damage thresholds: use armor.baseThresholds when armor is equipped, else thresholds equal actor level
          try {
            const actorLevel = Number(actor.system?.levelData?.level?.current ?? 0);

            // Gather equipped armor items to inspect their baseThresholds
            const equippedArmors = (actor.items || []).filter(i => i.type === 'armor' && i.system?.equipped);

            // Determine best (highest) baseThresholds among equipped armors, if any
            let armorMajorBase = 0;
            let armorSevereBase = 0;
            for (const a of equippedArmors) {
              try {
                const bt = a.system?.baseThresholds ?? {};
                const maj = Number(bt.major ?? 0);
                const sev = Number(bt.severe ?? 0);
                if (maj > armorMajorBase) armorMajorBase = maj;
                if (sev > armorSevereBase) armorSevereBase = sev;
              } catch (e) { /* ignore malformed armor entries */ }
            }

            // Also accept actor-level stored damage thresholds if present (defensive: different casings)
            try {
              const actorDT = actor.system?.damageThresholds ?? actor.system?.damagethresholds ?? {};
              const actorMaj = Number(actorDT?.major ?? 0);
              const actorSev = Number(actorDT?.severe ?? 0);
              if (actorMaj > armorMajorBase) armorMajorBase = actorMaj;
              if (actorSev > armorSevereBase) armorSevereBase = actorSev;
            } catch (e) {
              /* ignore actor damage threshold parsing errors */
            }

            // Define major and minor thresholds based on armor and level or set to level and level x 2
            const majorThreshold = (armorMajorBase > 0) ? (armorMajorBase) : actorLevel;
            const severeThreshold = (armorSevereBase > 0) ? (armorSevereBase) : (actorLevel * 2);

            // Render as three labels but only two numeric thresholds:
              // Compose a single stat row: "Minor <major>  Major <severe>  Severe"
              try {
                const minorLabel = game.i18n.localize('enhancedcombathud-daggerheart.hud.portrait.damageThreshold.minor');
                const majorLabel = game.i18n.localize('enhancedcombathud-daggerheart.hud.portrait.damageThreshold.major');
                const severeLabel = game.i18n.localize('enhancedcombathud-daggerheart.hud.portrait.damageThreshold.severe');

                const majorVal = majorThreshold > 0 ? String(majorThreshold) : '-';
                const severeVal = severeThreshold > 0 ? String(severeThreshold) : '-';

                // End with the 'Severe' label
                const composed = `${minorLabel} ${majorVal}  ${majorLabel} ${severeVal}  ${severeLabel}`;
                // Damage thresholds are rendered separately in a DT container so they can be
                // positioned independently of other stat blocks. Store them on a separate
                // array returned by getDTStatBlocks().
                // We'll push into a dtBlocks array via the new helper in getDTStatBlocks().
                // (no-op here)
              } catch (e) {
                // If composition fails, do not push a fallback stat; log for debugging
                dlog('warn', 'failed to compose damage threshold stat row', e);
              }
          } catch (e) {
            dlog('warn', 'damage threshold computation failed', e);
          }
        } else if (actor.type === "adversary") {
          const hp = system.resources?.hitPoints;
          const stress = system.resources?.stress;
          const difficulty = system.difficulty ?? 0;
          if (hp) pushStatBlock(statBlocks, "enhancedcombathud-daggerheart.hud.portrait.hp", "hp", hp.value, hp.max);
          if (stress) pushStatBlock(statBlocks, "enhancedcombathud-daggerheart.hud.portrait.stress", "stress", stress.value, stress.max);
          if (difficulty) pushStatBlock(statBlocks, "enhancedcombathud-daggerheart.hud.portrait.difficulty", "difficulty", difficulty);
        } else if (actor.type === "companion") {
          const stress = system.resources?.stress;
          const evasion = system.evasion ?? 0;
          if (stress) pushStatBlock(statBlocks, "enhancedcombathud-daggerheart.hud.portrait.stress", "stress", stress.value, stress.max);
          if (evasion) pushStatBlock(statBlocks, "enhancedcombathud-daggerheart.hud.portrait.evasion", "evasion", evasion);
        }

        return ui.ARGON.isFantasy ? this._sortForBars(statBlocks) : statBlocks;
      }

      // Build a separate set of stat rows containing only Damage Threshold values
      // so they can be positioned independently in the portrait.
      async getDTStatBlocks() {
        const actor = this.actor;
        const dtBlocks = [];
        // Companions have no hit points, so no damage thresholds either
        if (!actor || actor.type === 'environment' || actor.type === 'companion') return dtBlocks;

        try {
          const actorLevel = Number(actor.system?.levelData?.level?.current ?? 0);

          // Gather equipped armor items to inspect their baseThresholds
          const equippedArmors = (actor.items || []).filter(i => i.type === 'armor' && i.system?.equipped);

          // Determine best (highest) baseThresholds among equipped armors, if any
          let armorMajorBase = 0;
          let armorSevereBase = 0;
          for (const a of equippedArmors) {
            try {
              const bt = a.system?.baseThresholds ?? {};
              const maj = Number(bt.major ?? 0);
              const sev = Number(bt.severe ?? 0);
              if (maj > armorMajorBase) armorMajorBase = maj;
              if (sev > armorSevereBase) armorSevereBase = sev;
            } catch (e) { /* ignore malformed armor entries */ }
          }

          // Also accept actor-level stored damage thresholds if present (defensive: different casings)
          try {
            const actorDT = actor.system?.damageThresholds ?? actor.system?.damagethresholds ?? {};
            const actorMaj = Number(actorDT?.major ?? 0);
            const actorSev = Number(actorDT?.severe ?? 0);
            if (actorMaj > armorMajorBase) armorMajorBase = actorMaj;
            if (actorSev > armorSevereBase) armorSevereBase = actorSev;
          } catch (e) { /* ignore actor damage threshold parsing errors */ }

          const majorThreshold = (armorMajorBase > 0) ? (armorMajorBase) : actorLevel;
          const severeThreshold = (armorSevereBase > 0) ? (armorSevereBase) : (actorLevel * 2);

          const majorVal = majorThreshold > 0 ? String(majorThreshold) : '-';
          const severeVal = severeThreshold > 0 ? String(severeThreshold) : '-';

          // Push rows as [labelObj, valueObj] matching the shape used by pushStatBlock.
          dtBlocks.push([
            { text: game.i18n.localize('enhancedcombathud-daggerheart.hud.portrait.damageThreshold.major'), id: 'damage-threshold-major-label' },
            { text: majorVal, id: 'damage-threshold-major' },
          ]);
          dtBlocks.push([
            { text: game.i18n.localize('enhancedcombathud-daggerheart.hud.portrait.damageThreshold.severe'), id: 'damage-threshold-severe-label' },
            { text: severeVal, id: 'damage-threshold-severe' },
          ]);
        } catch (e) {
          dlog('warn', 'damage threshold computation failed', e);
        }

        return dtBlocks;
      }

      // Override render to insert a dedicated DT stat container that we position at
      // the top-right of the portrait. This keeps the core statBlocks rendering
      // intact while allowing independent placement for damage thresholds.
      async render() {
        const el = await super.render();
        try {
          // Remove any existing DT container (re-render safety)
          const existing = el.querySelector('.dt-stat-blocks');
          if (existing) existing.remove();

          if (ui.ARGON.isFantasy) this._decorateBars(el);

          const dtBlocks = await this.getDTStatBlocks();
          if (dtBlocks.length === 0) return el;

          // Compact style: one small block in line with the other stats
          if (ui.ARGON.isFantasy) {
            const block = document.createElement('div');
            block.classList.add('portrait-stat-block', 'dt-stat-blocks');
            block.dataset.tooltip = dtBlocks.map(([label, value]) => `${label.text} ${value.text}`).join(' / ');
            const label = document.createElement('span');
            label.textContent = game.i18n.localize('enhancedcombathud-daggerheart.hud.portrait.damageThreshold.label');
            const value = document.createElement('span');
            value.classList.add('portrait-stat-value');
            value.textContent = dtBlocks.map((row) => row[1].text).join(' / ');
            block.append(label, value);
            el.appendChild(block);
            return el;
          }

          const container = document.createElement('div');
          container.classList.add('portrait-stat-block', 'dt-stat-blocks');

          // Add localized title for Damage Thresholds
          const titleEl = document.createElement('div');
          titleEl.classList.add('dt-title');
          titleEl.textContent = game.i18n.localize('enhancedcombathud-daggerheart.hud.portrait.damageThreshold.label');
          container.appendChild(titleEl);

          for (const row of dtBlocks) {
            const rowEl = document.createElement('div');
            rowEl.classList.add('portrait-stat-row', 'dt-row');

            const labelSpan = document.createElement('span');
            labelSpan.classList.add('portrait-stat-label');
            labelSpan.textContent = row[0]?.text || '';

            const valueSpan = document.createElement('span');
            valueSpan.classList.add('portrait-stat-value');
            if (row[1]?.id) valueSpan.id = row[1].id;
            valueSpan.textContent = row[1]?.text || '';

            rowEl.appendChild(labelSpan);
            rowEl.appendChild(valueSpan);
            container.appendChild(rowEl);
          }

          // Ensure portrait container is positioned relative so absolute placement works.
          const portraitHud = el.querySelector('.portrait-hud') || el;
          portraitHud.style.position = portraitHud.style.position || 'relative';
          portraitHud.appendChild(container);
        } catch (e) {
          dlog('warn', 'DT render failed', e);
        }
        return el;
      }
    }

  // Category buttons
    class DaggerheartActionButton extends ItemButton {
      // Argon also creates these itself for pinned items, passing only the item.
      constructor({ item, action = null, ...options }) {
        super({ item, ...options });
        this._action = action ?? makeItemAction(item);
      }
      // The system rebuilds action objects whenever the item updates, so look up the current one.
      get action() {
        const id = this._action._id;
        if (!id) return this._action;
        const system = this.item?.system;
        if (system?.attack?._id === id) return system.attack;
        return system?.actions?.get?.(id) ?? this._action;
      }
      get label() {
        const itemName = this.item.name;
        const actionName = this.action.name;
        if (actionName === itemName || actionName === "Attack") return itemName;
        if (this.item.isProxy) return actionName;
        return actionName === undefined ? `${itemName}` : `${itemName}: ${actionName}`;
      }
      get icon() {
  // Prefer the item image for inventory types (weapon/armor/consumable/loot)
        const inventoryTypes = ["weapon", "armor", "consumable", "loot"];
        if (inventoryTypes.includes(this.item.type)) return this.item.img;
        return this.action.img || this.item.img;
      }
      async _onLeftClick(event) {
        // If this is a passive action, post its name/description to chat instead of attempting to 'use' it.
        if (this.action && this.action.actionType === "passive") {
          try {
            event?.preventDefault();
            const title = this.label || (this.item && this.item.name) || "";
            let rawDescription = this.action?.description || this.action?.system?.description || this.item?.system?.description || "";
            let description = "";
            try {
              description = rawDescription ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(rawDescription, { async: true, relativeTo: this.item }) : "";
            } catch (e) {
              description = rawDescription || "";
            }

            const content = `<div class=\"ech-passive-action\"><strong>${title}</strong>${description ? `<div class=\"ech-passive-desc\">${description}</div>` : ""}</div>`;

            // Determine speaker (prefer item.parent actor when available)
            let speaker = ChatMessage.getSpeaker();
            try {
              const parent = this.item?.parent || this.item?.actor || null;
              if (parent) {
                // When parent is an Actor instance
                if (parent?.id || parent?._id) speaker = { actor: parent.id ?? parent._id, alias: parent.name, actorUUID: parent.uuid };
              }
            } catch (e) {
              // fallback to default speaker
            }

            ChatMessage.create({ content, speaker });
            return;
          } catch (err) {
            console.warn('enhancedcombathud-daggerheart: failed to post passive action to chat', err);
          }
        }

        if (typeof this.action.use === "function") return this.action.use(event);
        if (typeof this.item?.use === "function") return this.item.use(event);
        ui.notifications.warn(`Action for '${this.label}' is not usable.`);
      }
      get hasTooltip() {
        return true;
      }

      async getTooltipData() {
        try {
          const title = this.label;
          // Collect candidate descriptions; we'll prefer a matched/full action's description
          // after we try to resolve the canonical action object.
          let rawDescriptionCandidate = (this.action?.description || this.action?.system?.description || this.item?.system?.description || "");
          let description = "";
          // Use item.system.type for domain cards; otherwise show item.type
          const subtitle = this.item.type === 'domainCard' ? (this.item?.system?.type || this.item.type) : (this.item.type || "");
          // Argon's tooltip template: `details` are label/value pairs, `properties` are badges
          const details = [];
          const properties = [];

          // Read tooltip display settings
          const showCost = game.settings.get(MODULE_ID, 'showTooltipCost');
          const showRecall = game.settings.get(MODULE_ID, 'showTooltipRecallCost');
          const showRecovery = game.settings.get(MODULE_ID, 'showTooltipRecovery');
          const showResourcesSetting = game.settings.get(MODULE_ID, 'showTooltipResources');
          const showDomainMeta = game.settings.get(MODULE_ID, 'showDomainMetadata');

          // Debug: show tooltip candidates
          dlog('getTooltipData candidates', { title, rawDescriptionCandidate, subtitle, showCost, showRecall, showRecovery, showResourcesSetting, showDomainMeta });

          // Resolve the action or item cost (array or object)
          try {
            let rawCost = this.action?.cost ?? this.action?.system?.cost ?? this.item?.system?.cost ?? null;

            // If no cost is found, look up the full action in `item.system.actions`.
            // This finds the real action when the button holds a lightweight/synthetic one.
            if ((!rawCost || (Array.isArray(rawCost) && rawCost.length === 0)) && this.item?.system?.actions) {
              try {
                const actionsObj = this.item.system.actions;
                let matchedAction = null;

                // Try matching by _id first
                if (this.action?._id) {
                  try {
                    if (actionsObj instanceof Map) {
                      matchedAction = actionsObj.get(this.action._id) ?? Array.from(actionsObj.values()).find(v => v._id === this.action._id);
                    } else if (typeof actionsObj === 'object') {
                      matchedAction = actionsObj[this.action._id] ?? Object.values(actionsObj).find(v => v._id === this.action._id);
                    }
                  } catch (idErr) {
                    // ignore id lookup errors
                  }
                }

                // If no id match, try matching by name and image
                if (!matchedAction) {
                  try {
                    const values = actionsObj instanceof Map ? Array.from(actionsObj.values()) : Object.values(actionsObj || {});

                    // Try matching by name and image
                    matchedAction = values.find(v => v && v.name === this.action?.name && v.img === this.action?.img);
                    if (matchedAction) {
                      const dbg = (typeof window !== 'undefined' && window.__ECH_DEBUG) || (game?.settings ? game.settings.get(MODULE_ID, 'debug') : false);
                      if (dbg) console.info('ECH Tooltip Debug: matched by name+img', { actionName: this.action?.name, actionImg: this.action?.img, matched: matchedAction });
                    }

                    // If still no match, prefer first action that has a cost
                    if (!matchedAction) {
                      const withCost = values.find(v => {
                        const c = v?.cost ?? v?.system?.cost;
                        return Array.isArray(c) ? c.length > 0 : !!c;
                      });
                      if (withCost) {
                        matchedAction = withCost;
                        const dbg = (typeof window !== 'undefined' && window.__ECH_DEBUG) || (game?.settings ? game.settings.get(MODULE_ID, 'debug') : false);
                        if (dbg) console.info('ECH Tooltip Debug: matched by heuristic (first with cost)', { actionName: this.action?.name, actionImg: this.action?.img, matched: matchedAction });
                      }
                    }

                    // Fallback: use the first action entry
                    if (!matchedAction) {
                      const first = values.length ? values[0] : null;
                      if (first) {
                        matchedAction = first;
                        const dbg = (typeof window !== 'undefined' && window.__ECH_DEBUG) || (game?.settings ? game.settings.get(MODULE_ID, 'debug') : false);
                        if (dbg) console.info('ECH Tooltip Debug: matched by fallback (first action)', { actionName: this.action?.name, actionImg: this.action?.img, matched: matchedAction });
                      }
                    }
                  } catch (nmErr) {
                    // ignore name+img lookup errors
                  }
                }

                if (matchedAction) rawCost = matchedAction.cost ?? matchedAction.system?.cost ?? rawCost;

                // Debug logging (controlled by module setting or window flag)
                try {
                  const dbg = (typeof window !== 'undefined' && window.__ECH_DEBUG) || (game?.settings ? game.settings.get(MODULE_ID, 'debug') : false);
                  if (dbg) console.info('ECH Tooltip Debug: resolved action cost', { actionId: this.action?._id, rawCostBefore: this.action?.cost, rawCostResolved: rawCost, matched: matchedAction });
                } catch (e) {
                  // ignore settings lookup failure
                }
              } catch (inner) {
                // ignore
              }
            }
                // For domain cards, also surface item-level recallCost or resource.value as a separate property

            // Prefer description from the matched/full action when available
            try {
              const matched = typeof matchedAction !== 'undefined' ? matchedAction : null;
              const rawDescription = (matched && (matched.description || matched.system?.description)) || rawDescriptionCandidate;
              description = rawDescription ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(rawDescription, { async: true, relativeTo: this.item }) : "";
              try { const dbg = (typeof window !== 'undefined' && window.__ECH_DEBUG) || (game?.settings ? game.settings.get(MODULE_ID, 'debug') : false); if (dbg) console.info('ECH Tooltip Debug: enriched description length', { len: (description||"").length }); } catch(e){}
            } catch (e) {
              // If enrichment fails, fall back to the candidate
              try {
                description = rawDescriptionCandidate ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(rawDescriptionCandidate, { async: true, relativeTo: this.item }) : "";
              } catch (ee) {
                description = "";
              }
            }

            const costText = typeof formatCost === 'function' ? formatCost(rawCost, this.item) : "";
            try {
              const dbg = (typeof window !== 'undefined' && window.__ECH_DEBUG) || (game?.settings ? game.settings.get(MODULE_ID, 'debug') : false);
              if (dbg) console.info('ECH Tooltip Debug: costText', { actionId: this.action?._id, costText, rawCost });
            } catch (e) {
              /* ignore */
            }
            if (costText && showCost) properties.push({ label: costText, isPrimary: true });

            // Domain cards also show their recall cost
            const recallCost = this.item?.type === 'domainCard' ? this.item.system?.recallCost : null;
            if (showRecall && recallCost !== undefined && recallCost !== null) {
              details.push({ label: 'enhancedcombathud-daggerheart.hud.tooltip.recallCost', value: recallCost });
            }
              // Add domain metadata (domain, level) when present
              try {
                if (this.item?.type === 'domainCard') {
                  const domain = this.item?.system?.domain;
                  const level = this.item?.system?.level;
                  if (domain) {
                    const domainLabel = (typeof domain === 'string' && domain.length)
                      ? domain
                          .split(/[-_\s]+/)
                          .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
                          .join(' ')
                      : domain;
                    if (showDomainMeta) details.push({ label: 'enhancedcombathud-daggerheart.hud.tooltip.domain', value: domainLabel });
                  }
                  if (level !== undefined && level !== null && showDomainMeta) details.push({ label: 'enhancedcombathud-daggerheart.hud.tooltip.level', value: level });
                }
                  } catch (e) {
                    // ignore
                  }
          } catch (e) {
            console.warn('enhancedcombathud-daggerheart: failed to compute cost for tooltip', e);
          }

          // Recovery (from action.uses.recovery or item.system.resource.recovery)
          let recovery = this.action?.uses?.recovery ?? this.action?.recovery ?? this.item?.system?.resource?.recovery ?? null;
          if (recovery) {
            // Map recovery tokens to localized labels
            try {
              if (typeof recovery === 'string') {
                const key = `enhancedcombathud-daggerheart.hud.recoveryTypes.${recovery}`;
                const localized = game.i18n.has(key) ? game.i18n.localize(key) : recovery;
                recovery = localized;
              }
            } catch (e) {
              // ignore localization lookup failures
            }
            if (showRecovery) details.push({ label: 'enhancedcombathud-daggerheart.hud.tooltip.recovery', value: recovery });
          }

          // The item's own resource (uses, tokens, etc.)
          const resource = this.item?.system?.resource;
          if (showResourcesSetting && resource && Number.isNumeric(resource.value)) {
            const value = Number.isNumeric(resource.max) ? `${resource.value} / ${resource.max}` : resource.value;
            details.push({ label: 'enhancedcombathud-daggerheart.hud.tooltip.resources', value });
          }

          // Range: prefer action-level, matched action, then item-level fields.
          try {
            const _rangeFrom = (a) => {
              try {
                if (!a) return null;
                return a?.range ?? a?.attack?.range ?? a?.system?.range ?? a?.system?.attack?.range ?? null;
              } catch (e) { return null; }
            };
            const matched = (typeof matchedAction !== 'undefined') ? matchedAction : null;
            let rangeVal = _rangeFrom(this.action) ?? _rangeFrom(matched) ?? this.item?.system?.range ?? this.item?.system?.attack?.range ?? null;
            // If still not found, scan item.system.actions for any action that defines a range
            if (!rangeVal && this.item?.system?.actions) {
              try {
                const actionsObj = this.item.system.actions;
                const values = actionsObj instanceof Map ? Array.from(actionsObj.values()) : Object.values(actionsObj || {});
                const found = values.find(v => _rangeFrom(v));
                if (found) rangeVal = _rangeFrom(found);
              } catch (e) {}
            }

            const showRange = game.settings.get(MODULE_ID, 'showTooltipRange');
            if (rangeVal && showRange) {
              let rangeLabel = rangeVal;
              try {
                const shortKey = `DAGGERHEART.CONFIG.Range.${rangeVal}.short`;
                const nameKey = `DAGGERHEART.CONFIG.Range.${rangeVal}.name`;
                if (game.i18n.has && game.i18n.has(shortKey)) rangeLabel = game.i18n.localize(shortKey);
                else if (game.i18n.has && game.i18n.has(nameKey)) rangeLabel = game.i18n.localize(nameKey);
              } catch (e) {}
              details.push({ label: 'enhancedcombathud-daggerheart.hud.tooltip.range', value: rangeLabel });
            }
            } catch (e) {
              // ignore range errors
            }

          try {
            const dbg = (typeof window !== 'undefined' && window.__ECH_DEBUG) || (game?.settings ? game.settings.get(MODULE_ID, 'debug') : false);
            if (dbg) console.info('ECH Tooltip Debug: description sources', { rawDescriptionCandidate, matchedAction, description });
          } catch (e) {
            // ignore
          }
          return {
            title,
            description,
            subtitle,
            details,
            propertiesLabel: "enhancedcombathud-daggerheart.hud.tooltip.cost",
            properties,
          };
        } catch (err) {
          console.warn("enhancedcombathud-daggerheart: tooltip build failed", err);
          return null;
        }
      }
    }

    // Accordion view for a single category (splits into Use/Passive accordions)
    class DaggerheartCategoryPanel extends AccordionPanel {
      constructor({ buttons, passiveButtons, id, label, icon, description }) {
        const inventoryOrder = ["weapon", "consumable", "armor", "loot"];

        // Sort function for buttons
        function sortButtons(buttons) {
          return buttons.sort((a, b) => {
            // If both buttons have a featureType (subclass ordering), use that order first
            const featureOrder = { foundation: 0, specialization: 1, mastery: 2 };
            const fa = a.featureType ?? null;
            const fb = b.featureType ?? null;
            if (fa && fb && fa !== fb) return (featureOrder[fa] ?? 0) - (featureOrder[fb] ?? 0);

            const aIndex = inventoryOrder.indexOf(a.item.type);
            const bIndex = inventoryOrder.indexOf(b.item.type);

            // If both are inventory, use the defined order
            if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;

            // If only one is inventory, it comes first
            if (aIndex !== -1) return -1;
            if (bIndex !== -1) return 1;

            // Otherwise, sort alphabetically by label
            return a.label.localeCompare(b.label);
          });
        }

        // Sort buttons if they exist
        const sortedButtons = buttons?.length ? sortButtons(buttons) : [];
        const sortedPassiveButtons = passiveButtons?.length ? sortButtons(passiveButtons) : [];

        const panelCategories = [];
        if (sortedButtons.length)
          panelCategories.push(
            new AccordionPanelCategory({
              label: game.i18n.localize("enhancedcombathud-daggerheart.hud.categories.use"),
              buttons: sortedButtons,
            })
          );
        if (sortedPassiveButtons.length)
          panelCategories.push(
            new AccordionPanelCategory({
              label: game.i18n.localize("enhancedcombathud-daggerheart.hud.categories.passive"),
              buttons: sortedPassiveButtons,
            })
          );

          // Pre-seed saved panel state so AccordionPanel.restoreState() (which runs
          // during the parent's _renderInner) will pick up the desired subpanel defaults.
          try {
            const panelId = id ?? label;
            const existing = ui.ARGON.getPanelState?.({ id: panelId });
            if (!existing && panelCategories.length) {
              const subPanelsState = panelCategories.map(() => true);
              const state = { visible: false, subPanels: subPanelsState };
              ui.ARGON.setPanelState?.(state, { id: panelId });
            }
          } catch (e) {
            // ignore storage errors
          }

          super({ id, accordionPanelCategories: panelCategories });
          this._defaultOpenHandled = false;
      }

  }

    // Category tile in the main Action Panel.
    class DaggerheartCategoryButton extends ButtonPanelButton {
      constructor({ label, icon, description, buttons, passiveButtons }) {
        super();
        this._label = label;
        this._icon = icon;
        this._description = description;
        this._buttons = buttons;
        this._passiveButtons = passiveButtons;
      }
      get label() {
        return this._label;
      }
      get icon() {
        return this._icon;
      }
      get description() {
        return this._description;
      }
      async _getPanel() {
        return new DaggerheartCategoryPanel({
          buttons: this._buttons,
          passiveButtons: this._passiveButtons,
          id: this.label,
          label: this.label,
          icon: this.icon,
          description: this.description,
        });
      }
    }

    // =============================================================
    // Main Action Panel
    // =============================================================
    class DaggerheartActionPanel extends ARGON.MAIN.ActionPanel {
      get label() {
        return game.i18n.localize("enhancedcombathud-daggerheart.hud.categories.moves");
      }

      async _getButtons() {
        const actor = this.actor;
        if (!actor || actor.type === "environment") return [];

        const categoryButtons = [];

        // --- LOGIC FOR CHARACTER ACTORS ---
        if (actor.type === "character") {
          const categoryOrder = [
            "inventory",
            "domain",
            "class",
            "subclass",
            "heritage",
            "feature",
          ];
          const categories = {
            inventory: makeCategory(
              "enhancedcombathud-daggerheart.hud.categories.inventory",
              "icons/svg/item-bag.svg"
            ),
            domain: makeCategory(
              "enhancedcombathud-daggerheart.hud.categories.domain",
              "systems/daggerheart/assets/icons/documents/items/card-play.svg"
            ),
            class: makeCategory(
              "enhancedcombathud-daggerheart.hud.categories.class",
              "systems/daggerheart/assets/icons/documents/items/laurel-crown.svg"
            ),
            subclass: makeCategory(
              "enhancedcombathud-daggerheart.hud.categories.subclass",
              "systems/daggerheart/assets/icons/documents/items/laurels.svg"
            ),
            heritage: makeCategory(
              "enhancedcombathud-daggerheart.hud.categories.heritage",
              "systems/daggerheart/assets/icons/documents/items/family-tree.svg"
            ),
            feature: makeCategory(
              "enhancedcombathud-daggerheart.hud.categories.feature",
              "systems/daggerheart/assets/icons/documents/items/stars-stack.svg"
            ),
            weapon: makeCategory(
              "enhancedcombathud-daggerheart.items.weapon.name",
              "icons/svg/sword.svg"
            ),
            armor: makeCategory(
              "enhancedcombathud-daggerheart.items.armor.name",
              "icons/svg/shield.svg"
            ),
            consumable: makeCategory(
              "enhancedcombathud-daggerheart.items.consumable.name",
              "icons/svg/potion.svg"
            ),
            loot: makeCategory(
              "enhancedcombathud-daggerheart.items.loot.name",
              "icons/svg/coins.svg"
            ),
          };

          // Subclass items will be added directly; the category panel sorts by featureType.

          for (const item of actor.items) {
            // Skips subclass features the character hasn't unlocked yet
            if (!actor.system.isItemAvailable(item)) continue;

            let categoryKey = "feature";
            switch (item.type) {
              case "weapon":
              case "consumable":
              case "armor":
              case "loot":
                categoryKey = "inventory";
                break;
              case "domainCard":
                categoryKey = "domain";
                break;
              case "class":
                categoryKey = "class";
                break;
              case "subclass":
                categoryKey = "subclass";
                break;
              case "ancestry":
              case "community":
                categoryKey = "heritage";
                break;
              case "feature":
                const origin = item.system.granter?.type;
                if (origin === "ancestry" || origin === "community") categoryKey = "heritage";
                else if (origin === "class" || origin === "subclass") categoryKey = origin;
                break;
            }

            // Only include domain cards in loadout (not in vault)
            if (categoryKey === "domain" && item.system.inVault) continue;

              // Respect user setting to show/hide loot items in the Inventory category
              if (item.type === "loot") {
                try {
                  const showLoot = game.settings.get(MODULE_ID, 'showLootItems');
                  if (!showLoot) continue;
                } catch (e) {
                  // If settings lookup fails, default to showing loot
                }
              }

              if (categories[categoryKey]) {
              let itemActions = [];

              // Domain cards: single button, use vs passive decided by presence of actions
              if (item.type === "domainCard") {
                itemActions.push(makeItemAction(item)); // actual fan-out happens in item.use()
              } else {
                if (item.system.attack) itemActions.push(item.system.attack);
                if (item.system.actions instanceof Map && item.system.actions.size > 0) {
                  itemActions.push(...item.system.actions.values());
                } else if (item.system.actions && typeof item.system.actions === "object") {
                  itemActions.push(...Object.values(item.system.actions));
                }
              }

              // For subclass features, the granter's identifier (foundation/specialization/mastery)
              // lets the category panel order them.
              const meta = categoryKey === 'subclass'
                ? { featureType: item.system.granter?.identifier || 'foundation' }
                : undefined;
              addButtonsToCategory(categories, categoryKey, item, itemActions, meta);
            }
          }

          // Subclass items were already added above with featureType metadata; the
          // category panel will sort them when building the UI.

          for (const key of categoryOrder) {
            if (
              categories[key].buttons.length > 0 ||
              categories[key].passiveButtons.length > 0
            ) {
              categoryButtons.push(new DaggerheartCategoryButton(categories[key]));
            }
          }
          return categoryButtons;
        }

        // --- LOGIC FOR ADVERSARY ACTORS ---
        else if (actor.type === "adversary") {
          const categories = {
            actions: makeCategory(
              "enhancedcombathud-daggerheart.hud.categories.actions",
              "icons/svg/sword.svg"
            ),
            feature: makeCategory(
              "enhancedcombathud-daggerheart.hud.categories.feature",
              "systems/daggerheart/assets/icons/documents/items/stars-stack.svg"
            ),
          };

          // Actor-level attack (top-level system.attack)
          if (actor.system.attack) {
            const attackData = actor.system.attack;
            // Mark passive if not defined
            if (!attackData.actionType) attackData.actionType = "passive";

    /**
     * Lightweight proxy for an actor-level attack.
     * This is intentionally not a Foundry Item. It exposes a minimal
     * `use(event)` API so the HUD can invoke the system attack path
     * without creating a temporary Item. This keeps behavior local to
     * the HUD module and avoids side-effects in the core system.
     */
    const proxy = {
              name: attackData.name || "Attack",
              img: attackData.img || "icons/svg/sword.svg",
              type: attackData.type || "attack",
              // Read through to the actor so the button always sees the current attack
              system: { get attack() { return actor.system.attack; } },
              parent: actor,
              // Provide a use() method that delegates to the attack data's use if present,
              // otherwise call actor.diceRoll with the attack payload so the system handles the roll.
              async use(event) {
                try {
                  if (attackData && typeof attackData.use === "function") {
                    return await attackData.use(event);
                  }
                } catch (e) {
      dlog('attackProxy', 'attackData.use threw', e);
                }

                // Fallback: construct a diceRoll config that mirrors how the system expects an attack.
                try {
                  const rollPayload = attackData.roll ?? attackData;
                  const cfg = {
                    event: event ?? {},
                    title: `${attackData.name ?? 'Attack'}: ${actor.name}`,
                    headerTitle: attackData.name ?? 'Attack',
                    roll: rollPayload,
                    hasRoll: true,
                  };
                  return await actor.diceRoll(cfg);
                } catch (err) {
      dlog('attackProxy', 'proxy attack use fallback failed', err);
                  return null;
                }
              }
            };

            // Add the proxy to the actions list so the HUD button shows up and will call proxy.use()
            addButtonsToCategory(categories, "actions", proxy, [attackData]);
          }

          // Feature items
          for (const item of actor.items) {
            if (item.type !== "feature") continue;

            let itemActions = [];
              if (item.type === "feature") {
                const action = {
                  name: item.name,
                  img: item.img,
                  actionType: hasActions(item.system.actions) ? "use" : "passive",
                  execute: () => {}, // actual fan-out happens in item.use()
                };
                itemActions.push(action);
              } else {
                if (item.system.attack) itemActions.push(item.system.attack);
                if (item.system.actions instanceof Map && item.system.actions.size > 0) {
                  itemActions.push(...item.system.actions.values());
                } else if (item.system.actions && typeof item.system.actions === "object") {
                  itemActions.push(...Object.values(item.system.actions));
                }
              }
            addButtonsToCategory(categories, "feature", item, itemActions);
          }

          for (const key in categories) {
            if (
              categories[key].buttons.length > 0 ||
              categories[key].passiveButtons.length > 0
            ) {
              categoryButtons.push(new DaggerheartCategoryButton(categories[key]));
            }
          }
          return categoryButtons;
        }

        // --- LOGIC FOR COMPANION ACTORS (extend later if needed) ---
        return categoryButtons;
      }
    }

  // =============================================================
  // Register panels with Argon
  // =============================================================
  // Argon tooltip for Daggerheart
    class DaggerheartTooltip extends ARGON.CORE.Tooltip {
      get classes() {
        return ["daggerheart-tooltip", ...super.classes];
      }
    }

    // Daggerheart has no turn order, so the button gives up the spotlight instead of passing it down the list.
    // It has no initiative either, but Argon's compact style offers to roll it until every combatant has one.
    class DaggerheartPassTurnPanel extends ARGON.PREFAB.PassTurnPanel {
      // Argon derives the template from the parent class, and there is none for PassTurnPanel
      get template() {
        return "modules/enhancedcombathud/templates/partials/ActionPanel.hbs";
      }
      async _getButtons() {
        const buttons = await super._getButtons();
        for (const button of buttons) {
          Object.defineProperties(button, {
            needsInitiative: { value: false },
            label: { value: "enhancedcombathud-daggerheart.hud.endSpotlight" },
            // Same update as the system's combat tracker makes when it clears the spotlight
            _onLeftClick: {
              value: async () => {
                if (button.isTurn) await game.combat.update({ turn: null, round: game.combat.round + 1 });
              },
            },
          });
        }
        return buttons;
      }
    }

    const enableMacroPanel = game.settings.get(MODULE_ID, "macroPanel");
    const mainPanels = [DaggerheartActionPanel];
    if (enableMacroPanel) mainPanels.push(ARGON.PREFAB.MacroPanel);
    mainPanels.push(DaggerheartPassTurnPanel);

  CoreHUD.defineTooltip(DaggerheartTooltip);
  CoreHUD.defineSupportedActorTypes(["character", "adversary", "companion"]);
    CoreHUD.definePortraitPanel(DaggerheartPortraitPanel);
    CoreHUD.defineDrawerPanel(DaggerheartTraitsPanel);
    CoreHUD.defineMainPanels(mainPanels);
    CoreHUD.defineWeaponSets(DummyComponent);
    CoreHUD.defineMovementHud(null);
    CoreHUD.defineButtonHud(DaggerheartButtonHud);

    // Armor slots and equipped gear change items (or effects on items), which Argon's portrait doesn't watch.
    const refreshPortrait = (item) => {
      const hudActor = ui.ARGON?._actor;
      if (hudActor && item?.parent === hudActor) ui.ARGON.components.portrait?.refresh();
    };
    Hooks.on("updateItem", (item, changes) => {
      refreshPortrait(item);
      // A new subclass tier unlocks features the panels were built without
      const tierChanged = foundry.utils.hasProperty(changes, "system.featureState");
      if (tierChanged && item.parent && item.parent === ui.ARGON?._actor) ui.ARGON.refresh();
    });
    for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
      Hooks.on(hook, (effect) => refreshPortrait(effect.parent));
    }
  });
}
