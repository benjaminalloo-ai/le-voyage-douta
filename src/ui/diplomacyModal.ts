import { BARTER_OFFERS, type BarterOffer, type ResourceId } from '../core/craftingData';
import { iconSvg } from '../core/icons';
import type { CraftingSystem } from '../gameplay/craftingSystem';
import type { EnemyTribe } from '../gameplay/tribeAndWildlife';

export interface DiplomacyCallbacks {
  onBarter: (tribe: EnemyTribe, offer: BarterOffer) => void;
  onToggleRelation: (tribe: EnemyTribe, target: 'peace' | 'war') => void;
}

/**
 * V18 AI Tribe Diplomacy & Barter Modal:
 * Allows peaceful resource trading with rival AI tribes instead of forcing war!
 */
export class DiplomacyModal {
  private el: HTMLElement;
  private bodyEl: HTMLElement;
  private tribes: EnemyTribe[] = [];

  constructor(
    parent: HTMLElement,
    private crafting: CraftingSystem,
    private cb: DiplomacyCallbacks
  ) {
    this.el = document.createElement('div');
    this.el.className = 'crate-modal';
    this.el.id = 'diplomacy-modal';
    this.el.innerHTML = `
      <div class="crate-card diplomacy-card">
        <div class="craft-head">
          <span>${iconSvg('peace', 24)} Clans & Troc</span>
          <button class="craft-close" id="diplo-close" aria-label="Fermer">✕</button>
        </div>
        <div class="diplo-body" id="diplo-body"></div>
      </div>
    `;
    parent.appendChild(this.el);
    this.bodyEl = this.el.querySelector('#diplo-body')!;
    this.el.querySelector('#diplo-close')?.addEventListener('click', () => this.close());
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.close();
    });
  }

  public open(tribes: EnemyTribe[]): void {
    this.tribes = tribes;
    this.render();
    this.el.classList.add('open');
  }

  public close(): void {
    this.el.classList.remove('open');
  }

  public isOpen(): boolean {
    return this.el.classList.contains('open');
  }

  public render(): void {
    this.bodyEl.innerHTML = '';
    const alive = this.tribes.filter((t) => t.alive);
    if (alive.length === 0) {
      this.bodyEl.innerHTML = `<p class="craft-empty">Aucun autre clan actif sur cette carte.</p>`;
      return;
    }

    for (const t of alive) {
      const isPeace = t.relation !== 'war';
      const card = document.createElement('div');
      card.className = 'diplo-tribe-card';
      card.innerHTML = `
        <div class="diplo-head">
          <span class="diplo-dot" style="background:${t.color}"></span>
          <strong>${t.name}</strong>
          <span class="diplo-status ${isPeace ? 'peace' : 'war'}">${isPeace ? '🤝 Paix' : '⚔️ Guerre'}</span>
          <button type="button" class="diplo-rel-btn ${isPeace ? 'to-war' : 'to-peace'}">
            ${isPeace ? 'Guerre' : 'Paix'}
          </button>
        </div>
        ${
          isPeace
            ? `<div class="diplo-offers"></div>`
            : `<div class="diplo-war-note">En guerre — proposez la paix pour rouvrir le troc.</div>`
        }
      `;
      card.querySelector('.diplo-rel-btn')!.addEventListener('click', () => {
        this.cb.onToggleRelation(t, isPeace ? 'war' : 'peace');
        this.render();
      });

      const offersEl = card.querySelector('.diplo-offers');
      if (offersEl) {
        for (const offer of BARTER_OFFERS) {
          const have = this.crafting.getResourceCount(offer.give as ResourceId);
          const ok = have >= offer.giveQty;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `diplo-offer-btn${ok ? ' ok' : ''}`;
          btn.disabled = !ok;
          btn.innerHTML = `
            <span class="ico-qty">${iconSvg(offer.give, 22)}<b>${offer.giveQty}</b></span>
            <span class="diplo-arrow">⇄</span>
            <span class="ico-qty gain">${iconSvg(offer.get, 22)}<b>${offer.getQty}</b></span>
          `;
          btn.addEventListener('click', () => {
            this.cb.onBarter(t, offer);
            this.render();
          });
          offersEl.appendChild(btn);
        }
      }
      this.bodyEl.appendChild(card);
    }
  }
}
