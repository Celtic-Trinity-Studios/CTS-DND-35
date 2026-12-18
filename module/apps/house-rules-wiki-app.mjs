/**
 * Searchable in-game House Rules Wiki window for CTS 3.5e SRD.
 * Accessible to both GMs and players; highlights rules that differ from RAW
 * in the current world and live-refreshes when the GM updates House Rules.
 */

import {
  buildHouseRulesWikiData,
  filterHouseRulesWikiEntries,
} from "../helpers/house-rules-wiki.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

export class HouseRulesWikiApp extends BaseApplication {
  static _instance = null;

  constructor(options = {}) {
    super(options);
    this._activeNav = "overview";
    this._searchQuery = "";
    this._activeOnly = false;
    this._pendingRuleKey = null;
    this._wikiData = null;
  }

  /**
   * Open (or focus) the singleton House Rules Wiki window.
   * @param {{ ruleKey?: string, section?: string, activeOnly?: boolean }} [options]
   */
  static open(options = {}) {
    if (!this._instance) {
      this._instance = new this();
    }
    if (options?.activeOnly !== undefined) {
      this._instance._activeOnly = Boolean(options.activeOnly);
    }
    if (options?.section) {
      this._instance._activeNav = String(options.section);
    }
    if (options?.ruleKey) {
      this._instance._activeNav = "all";
      this._instance._searchQuery = "";
      this._instance._activeOnly = false;
      this._instance._pendingRuleKey = String(options.ruleKey);
    }
    this._instance.render(true, { focus: true });
    return this._instance;
  }

  static refreshIfOpen() {
    if (this._instance?.rendered) {
      this._instance.render(false);
    }
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-house-rules-wiki",
      title: "CTS 3.5e SRD — House Rules Wiki",
      classes: ["cts-dnd-35", "cts-hr-app", "cts-hrw-app"],
      template: "systems/cts-dnd-35/templates/apps/house-rules-wiki.hbs",
      width: 900,
      height: 700,
      resizable: true,
      scrollY: [".cts-hrw-main"],
    });
  }

  getData() {
    const data = buildHouseRulesWikiData(getHouseRules(), {
      isGM: Boolean(game.user?.isGM),
      version: game.system?.version || "",
    });
    this._wikiData = data;
    return {
      ...data,
      activeNav: this._activeNav,
      searchQuery: this._searchQuery,
      activeOnly: this._activeOnly,
    };
  }

  activateListeners(html) {
    super.activateListeners(html);

    const $search = html.find(".cts-hrw-search");
    const $clear = html.find(".cts-hrw-search-clear");
    const $activeOnly = html.find(".cts-hrw-active-toggle");
    const $navItems = html.find(".cts-hrw-nav-item");
    const $main = html.find(".cts-hrw-main");

    const applyView = () => {
      const q = this._searchQuery.trim();
      const isFiltering = Boolean(q || this._activeOnly);
      $clear.toggle(Boolean(q));
      $activeOnly.toggleClass("is-active", this._activeOnly);
      $navItems.each((_i, el) => {
        el.classList.toggle("is-active", el.dataset.nav === this._activeNav);
      });

      const showOverview = !isFiltering && this._activeNav === "overview";
      const showGuides = !isFiltering && this._activeNav === "guides";
      const showTables = !isFiltering && this._activeNav === "tables";
      const isRuleCategory =
        this._activeNav === "all" ||
        (this._wikiData?.categories || []).some((c) => c.id === this._activeNav);
      const showRules = isFiltering || isRuleCategory || showOverview;

      html.find('[data-panel="overview"]').toggle(showOverview);
      html.find('[data-panel="guides"]').toggle(showGuides);
      html.find('[data-panel="tables"]').toggle(showTables);

      const catFilter = isRuleCategory ? this._activeNav : "all";
      const matchedSet = new Set(
        filterHouseRulesWikiEntries(this._wikiData, {
          query: q,
          category: isFiltering ? "all" : catFilter,
          activeOnly: this._activeOnly,
        }),
      );

      let visibleCards = 0;
      html.find(".cts-hrw-category").each((_i, catEl) => {
        const $cat = $(catEl);
        if (!showRules || showOverview) {
          $cat.hide();
          return;
        }
        let catVisible = 0;
        $cat.find(".cts-hrw-section").each((_j, secEl) => {
          const $sec = $(secEl);
          let secVisible = 0;
          $sec.find(".cts-hrw-card").each((_k, cardEl) => {
            const ok = matchedSet.has(cardEl.dataset.ruleKey);
            cardEl.hidden = !ok;
            if (ok) secVisible += 1;
          });
          $sec.toggle(secVisible > 0);
          catVisible += secVisible;
        });
        $cat.toggle(catVisible > 0);
        visibleCards += catVisible;
      });

      const showEmpty = (isFiltering || isRuleCategory) && !showOverview && visibleCards === 0;
      html.find(".cts-hrw-empty").toggle(showEmpty);
      html.find(".cts-hrw-result-count").text(
        isFiltering ? `${visibleCards} of ${this._wikiData.totalCount} rules shown` : `${this._wikiData.totalCount} total rules`,
      );
    };

    const jumpToRule = (ruleKey) => {
      if (!ruleKey) return;
      this._activeNav = "all";
      this._searchQuery = "";
      this._activeOnly = false;
      $search.val("");
      applyView();
      const target = html.find(`.cts-hrw-card[data-rule-key="${CSS.escape(ruleKey)}"]`)[0];
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        target.classList.remove("is-flash");
        void target.offsetWidth;
        target.classList.add("is-flash");
      }
    };

    $search.on("input", (ev) => {
      this._searchQuery = String(ev.currentTarget.value || "");
      applyView();
    });

    $clear.on("click", (ev) => {
      ev.preventDefault();
      this._searchQuery = "";
      $search.val("").trigger("focus");
      applyView();
    });

    $activeOnly.on("click", (ev) => {
      ev.preventDefault();
      this._activeOnly = !this._activeOnly;
      applyView();
    });

    $navItems.on("click", (ev) => {
      ev.preventDefault();
      this._activeNav = String(ev.currentTarget.dataset.nav || "overview");
      if (this._searchQuery) {
        this._searchQuery = "";
        $search.val("");
      }
      if (this._activeOnly && (this._activeNav === "overview" || this._activeNav === "guides" || this._activeNav === "tables")) {
        this._activeOnly = false;
      }
      applyView();
      if ($main[0]) $main[0].scrollTop = 0;
    });

    html.find(".cts-hrw-jump-rule").on("click", (ev) => {
      ev.preventDefault();
      jumpToRule(ev.currentTarget.dataset.ruleKey);
    });

    html.find(".cts-hrw-open-settings").on("click", (ev) => {
      ev.preventDefault();
      game.ctsdnd35?.openHouseRules?.();
    });

    html.find(".cts-hrw-reset-filters").on("click", (ev) => {
      ev.preventDefault();
      this._searchQuery = "";
      this._activeOnly = false;
      this._activeNav = "all";
      $search.val("");
      applyView();
    });

    applyView();

    if (this._pendingRuleKey) {
      const key = this._pendingRuleKey;
      this._pendingRuleKey = null;
      requestAnimationFrame(() => jumpToRule(key));
    }
  }
}
