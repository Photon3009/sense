import { calculateTooltipPosition } from './positioning';
import type { SelectionPosition, MeaningResponse, ModelStatus } from '../../shared/types';
import tooltipStyles from './tooltip.css?raw';

const CLOSE_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
const ERROR_ICON = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>`;

type TooltipState =
  | { type: 'loading' }
  | { type: 'result'; meaning: string; cached?: boolean }
  | { type: 'error'; message: string }
  | { type: 'init-required'; status: ModelStatus }
  | { type: 'initializing'; progress: number; text: string };

interface TooltipOptions {
  onClose: () => void;
  onInitModel: () => void;
}

class Tooltip {
  private host: HTMLElement | null = null;
  private shadowRoot: ShadowRoot | null = null;
  private container: HTMLElement | null = null;
  private options: TooltipOptions;
  private currentPosition: SelectionPosition | null = null;
  private selectedText: string = '';

  constructor(options: TooltipOptions) {
    this.options = options;
  }

  private ensureHost(): ShadowRoot {
    if (this.shadowRoot) return this.shadowRoot;

    this.host = document.createElement('div');
    this.host.id = 'sense-tooltip-host';
    this.host.style.cssText = 'all: initial !important; position: absolute !important; top: 0 !important; left: 0 !important; z-index: 2147483647 !important;';
    document.body.appendChild(this.host);

    this.shadowRoot = this.host.attachShadow({ mode: 'open' });

    // Inject styles
    const style = document.createElement('style');
    style.textContent = tooltipStyles;
    this.shadowRoot.appendChild(style);

    // Create container
    this.container = document.createElement('div');
    this.container.className = 'sense-tooltip';
    this.container.style.display = 'none';
    this.shadowRoot.appendChild(this.container);

    return this.shadowRoot;
  }

  show(selectedText: string, position: SelectionPosition): void {
    this.ensureHost();
    this.selectedText = selectedText;
    this.currentPosition = position;

    this.render({ type: 'loading' });
    this.updatePosition();
    this.container!.style.display = 'block';
  }

  hide(): void {
    if (this.container) {
      this.container.style.display = 'none';
    }
  }

  destroy(): void {
    if (this.host) {
      this.host.remove();
      this.host = null;
      this.shadowRoot = null;
      this.container = null;
    }
  }

  updateState(state: TooltipState): void {
    this.render(state);
    this.updatePosition();
  }

  private updatePosition(): void {
    if (!this.container || !this.currentPosition) return;

    const pos = calculateTooltipPosition(this.currentPosition, this.container);
    this.container.style.top = `${pos.top}px`;
    this.container.style.left = `${pos.left}px`;
  }

  private render(state: TooltipState): void {
    if (!this.container) return;

    const header = `
      <div class="sense-tooltip-header">
        <span class="sense-tooltip-selected">${this.escapeHtml(this.selectedText)}</span>
        <button class="sense-tooltip-close" title="Close (Esc)">${CLOSE_ICON}</button>
      </div>
    `;

    let content = '';

    switch (state.type) {
      case 'loading':
        content = `
          <div class="sense-tooltip-loading">
            <div class="sense-spinner"></div>
            <span>Getting contextual meaning...</span>
          </div>
        `;
        break;

      case 'result':
        content = `
          <div class="sense-tooltip-content">
            ${this.escapeHtml(state.meaning)}
            ${state.cached ? '<span style="opacity: 0.6; font-size: 12px;"> (cached)</span>' : ''}
          </div>
        `;
        break;

      case 'error':
        content = `
          <div class="sense-tooltip-error">
            ${ERROR_ICON}
            <span>${this.escapeHtml(state.message)}</span>
          </div>
        `;
        break;

      case 'init-required':
        content = `
          <div class="sense-tooltip-init">
            <div class="sense-tooltip-init-text">
              AI model needs to be loaded first. Click the extension icon to choose and download a model.
            </div>
          </div>
        `;
        break;

      case 'initializing':
        content = `
          <div class="sense-tooltip-init">
            <div class="sense-tooltip-init-text">${this.escapeHtml(state.text)}</div>
            <div class="sense-tooltip-progress">
              <div class="sense-progress-bar">
                <div class="sense-progress-fill" style="width: ${state.progress}%"></div>
              </div>
              <div class="sense-progress-text">${Math.round(state.progress)}% complete</div>
            </div>
          </div>
        `;
        break;
    }

    this.container.innerHTML = header + content;

    // Attach event listeners
    const closeBtn = this.container.querySelector('.sense-tooltip-close');
    closeBtn?.addEventListener('click', () => this.options.onClose());

    const initBtn = this.container.querySelector('.sense-tooltip-init-btn');
    initBtn?.addEventListener('click', () => this.options.onInitModel());
  }

  private escapeHtml(text: string): string {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

export function createTooltip(options: TooltipOptions): Tooltip {
  return new Tooltip(options);
}

export type { Tooltip, TooltipState };
