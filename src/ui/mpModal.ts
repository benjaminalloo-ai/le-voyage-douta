import { iconSvg } from '../core/icons';

export interface MpModalCallbacks {
  onHost: () => string;
  onJoin: (code: string) => boolean;
  onDisconnect: () => void;
  onSendChat: (text: string) => void;
}

const QUICK_EMOTES = ['Salut !', 'Suis-moi !', 'À l’aide !', 'Attaque !', 'Merci !'];

/**
 * Multiplayer invite-code modal (P2P WebRTC PeerJS + instant same-browser BroadcastChannel fallback).
 */
export class MpModal {
  private modalEl: HTMLElement;
  private statusEl: HTMLElement;
  private dotEl: HTMLElement;
  private codeBoxEl: HTMLElement;
  private codeValEl: HTMLElement;
  private joinInput: HTMLInputElement;
  private chatLogEl: HTMLElement;
  private chatWrapEl: HTMLElement;
  private chatInput: HTMLInputElement;
  private leaveBtn: HTMLButtonElement;
  private currentCode: string | null = null;
  private messages: { name: string; text: string }[] = [];

  constructor(container: HTMLElement, private cb: MpModalCallbacks) {
    this.modalEl = document.createElement('div');
    this.modalEl.className = 'mp-modal';
    this.modalEl.id = 'mp-modal';
    this.modalEl.innerHTML = `
      <div class="mp-card">
        <div class="craft-head">
          <span>${iconSvg('mp', 22)} Multijoueur — Code d’invitation</span>
          <button type="button" class="craft-close" id="mp-close" aria-label="Fermer">✕</button>
        </div>
        <div class="mp-status-bar">
          <span class="mp-dot" id="mp-dot"></span>
          <span id="mp-status">Hors ligne</span>
        </div>

        <div class="mp-grid">
          <div class="mp-box">
            <strong>Héberger ma vallée</strong>
            <small>Partagez ce code pour inviter un ami dans la même carte.</small>
            <button type="button" class="start-btn primary mp-act" id="mp-host-btn">Créer un code</button>
            <div class="mp-code-display" id="mp-code-box" style="display:none">
              <div class="mp-code-val" id="mp-code-val">OUTA-0000</div>
              <div class="mp-copy-row">
                <button type="button" class="chip" id="mp-copy-code">Copier code</button>
                <button type="button" class="chip" id="mp-copy-link">Copier lien</button>
              </div>
            </div>
          </div>

          <div class="mp-box">
            <strong>Rejoindre une session</strong>
            <small>Saisissez le code affiché sur la session de votre ami.</small>
            <input type="text" class="mii-input mp-input" id="mp-join-input" placeholder="OUTA-XXXX" maxlength="9" autocomplete="off" />
            <button type="button" class="start-btn secondary mp-act" id="mp-join-btn">Rejoindre la map</button>
          </div>
        </div>

        <div class="mp-chat-wrap" id="mp-chat-wrap" style="display:none">
          <div class="mp-chat-log" id="mp-chat-log"></div>
          <div class="mp-emotes">
            ${QUICK_EMOTES.map((t) => `<button type="button" class="filter-chip" data-emote="${t}">${t}</button>`).join('')}
          </div>
          <div class="mp-chat-row">
            <input type="text" class="mii-input" id="mp-chat-input" placeholder="Message rapide…" maxlength="80" />
            <button type="button" class="craft-action" id="mp-chat-send">Envoyer</button>
          </div>
        </div>

        <div class="mp-footer">
          <small class="mp-note">P2P WebRTC direct (sans serveur dédié) · synchronisation instantanée entre onglets d’un même navigateur.</small>
          <button type="button" class="poi-tp danger" id="mp-leave-btn" style="display:none">Quitter la session</button>
        </div>
      </div>
    `;
    container.appendChild(this.modalEl);

    this.statusEl = this.modalEl.querySelector('#mp-status')!;
    this.dotEl = this.modalEl.querySelector('#mp-dot')!;
    this.codeBoxEl = this.modalEl.querySelector('#mp-code-box')!;
    this.codeValEl = this.modalEl.querySelector('#mp-code-val')!;
    this.joinInput = this.modalEl.querySelector('#mp-join-input')!;
    this.chatLogEl = this.modalEl.querySelector('#mp-chat-log')!;
    this.chatWrapEl = this.modalEl.querySelector('#mp-chat-wrap')!;
    this.chatInput = this.modalEl.querySelector('#mp-chat-input')!;
    this.leaveBtn = this.modalEl.querySelector('#mp-leave-btn')!;

    this.modalEl.querySelector('#mp-close')!.addEventListener('click', () => this.close());
    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl) this.close();
    });

    this.modalEl.querySelector('#mp-host-btn')!.addEventListener('click', () => {
      const code = this.cb.onHost();
      this.currentCode = code;
      this.codeValEl.textContent = code;
      this.codeBoxEl.style.display = 'flex';
      this.chatWrapEl.style.display = 'block';
      this.leaveBtn.style.display = 'inline-flex';
    });

    this.modalEl.querySelector('#mp-copy-code')!.addEventListener('click', (e) => {
      if (!this.currentCode) return;
      navigator.clipboard?.writeText(this.currentCode).catch(() => {});
      const btn = e.currentTarget as HTMLElement;
      btn.textContent = 'Copié ✓';
      setTimeout(() => (btn.textContent = 'Copier code'), 1500);
    });

    this.modalEl.querySelector('#mp-copy-link')!.addEventListener('click', (e) => {
      if (!this.currentCode) return;
      const url = `${location.origin}${location.pathname}?join=${encodeURIComponent(this.currentCode)}`;
      navigator.clipboard?.writeText(url).catch(() => {});
      const btn = e.currentTarget as HTMLElement;
      btn.textContent = 'Lien copié ✓';
      setTimeout(() => (btn.textContent = 'Copier lien'), 1500);
    });

    const triggerJoin = () => {
      const raw = this.joinInput.value.trim();
      if (!raw) return;
      const ok = this.cb.onJoin(raw);
      if (ok) {
        this.chatWrapEl.style.display = 'block';
        this.leaveBtn.style.display = 'inline-flex';
      }
    };
    this.modalEl.querySelector('#mp-join-btn')!.addEventListener('click', triggerJoin);
    this.joinInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') triggerJoin();
    });

    this.modalEl.querySelectorAll('[data-emote]').forEach((b) => {
      b.addEventListener('click', () => {
        const msg = (b as HTMLElement).dataset.emote || '';
        this.cb.onSendChat(msg);
      });
    });
    const sendTxt = () => {
      const t = this.chatInput.value.trim();
      if (!t) return;
      this.chatInput.value = '';
      this.cb.onSendChat(t);
    };
    this.modalEl.querySelector('#mp-chat-send')!.addEventListener('click', sendTxt);
    this.chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendTxt();
    });

    this.leaveBtn.addEventListener('click', () => {
      this.cb.onDisconnect();
      this.currentCode = null;
      this.codeBoxEl.style.display = 'none';
      this.chatWrapEl.style.display = 'none';
      this.leaveBtn.style.display = 'none';
    });
  }

  public open(prefillCode?: string): void {
    if (prefillCode) this.joinInput.value = prefillCode;
    this.modalEl.classList.add('open');
  }

  public close(): void {
    this.modalEl.classList.remove('open');
  }

  public isOpen(): boolean {
    return this.modalEl.classList.contains('open');
  }

  public setStatus(label: string, code: string | null, peerCount: number): void {
    this.statusEl.textContent = label;
    this.currentCode = code;
    const online = Boolean(code);
    this.dotEl.className = `mp-dot${peerCount > 1 ? ' connected' : online ? ' waiting' : ''}`;
    if (code) {
      this.codeValEl.textContent = code;
      this.codeBoxEl.style.display = 'flex';
      this.chatWrapEl.style.display = 'block';
      this.leaveBtn.style.display = 'inline-flex';
    } else {
      this.codeBoxEl.style.display = 'none';
      this.chatWrapEl.style.display = 'none';
      this.leaveBtn.style.display = 'none';
    }
  }

  public appendChat(fromName: string, text: string): void {
    this.messages.push({ name: fromName, text });
    if (this.messages.length > 10) this.messages.shift();
    this.chatLogEl.innerHTML = this.messages
      .map((m) => `<div class="mp-msg"><b>${m.name.replace(/</g, '&lt;')}</b> : ${m.text.replace(/</g, '&lt;')}</div>`)
      .join('');
    this.chatLogEl.scrollTop = this.chatLogEl.scrollHeight;
  }
}
