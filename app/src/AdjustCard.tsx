import { t } from './i18n';
import { useLayer } from './nav';
import { Card } from './Controls';
import { CARD, cardBottom, cardPadding, setCardBottom, setCardPadding } from './settings';
import { Slider, sliderKey } from './Slider';
import { setAdjusting } from './state';

/** Sets the place and size of the card shown while watching, with the card itself over the whole picture. */
export function AdjustCard() {
  let root!: HTMLDivElement;
  const close = () => setAdjusting(false);
  useLayer(() => root, close, sliderKey);
  return <div class="adjusting">
    <div class="adjust settings" ref={root} role="dialog" aria-label={t('card')}>
      <h2>{t('card')}</h2>
      <Slider name="cardBottom" value={cardBottom()} from={CARD.bottom.from} to={CARD.bottom.to} step={CARD.bottom.step} set={setCardBottom} marks shown={String(cardBottom())} />
      <Slider name="cardPadding" value={cardPadding()} from={CARD.padding.from} to={CARD.padding.to} step={CARD.padding.step} set={setCardPadding} marks shown={String(cardPadding())} />
      <div class="choices">
        <button data-nav onClick={() => { setCardBottom(CARD.bottom.first); setCardPadding(CARD.padding.first); }}>{t('reset')}</button>
        <button data-nav onClick={close}>{t('close')}</button>
      </div>
    </div>
    {/* Only to look at: with all its buttons, as it is at its largest. */}
    <div class="sample" aria-hidden="true"><Card /></div>
  </div>;
}
