import { mulberry32 } from '../core/math';
import { storage } from '../core/storage';
import { makeQuiz, SIGN_INFO, type SignInfo } from '../world/signInfo';
import { signCanvas } from '../world/textures';
import { el, esc } from './dom';

const KEY = 'ssc-sign-quiz-best';

/** Sign recognition quiz and a browsable catalogue of all signs. */
export function signQuiz(): HTMLElement {
  const root = el('div', { class: 'sign-quiz' });
  const button = (text: string, cls: string, fn: () => void) => {
    const b = el('button', { class: `btn ${cls}`, text });
    b.onclick = fn;
    return b;
  };

  const home = () => {
    const best = storage.get<number | null>(KEY, null);
    const gallery = el('div', { class: 'sign-gallery' });
    for (const s of SIGN_INFO) gallery.append(el('div', { class: 'sign-item' }, [signCanvas(s.kind), el('div', { html: `<b>${esc(s.name)}</b><small>${esc(s.desc)}</small>` })]));
    root.replaceChildren(
      el('div', { class: 'card sign-intro' }, [
        el('div', { html: `<h3>Levha tanıma testi</h3><p>10 levha gösterilir; her biri için doğru anlamı seçin.${best != null ? ` En iyi sonucunuz: <b>${best}/10</b>.` : ''}</p>` }),
        button('Testi başlat', 'primary big', start),
      ]),
      gallery
    );
  };

  const start = () => {
    const qs = makeQuiz(mulberry32(Date.now() >>> 0), 10);
    const wrong: SignInfo[] = [];
    let i = 0;
    const show = () => {
      if (i >= qs.length) {
        const score = qs.length - wrong.length;
        if (score > storage.get<number>(KEY, -1)) storage.set(KEY, score);
        root.replaceChildren(
          el('div', { class: 'card quiz-card' }, [
            el('h3', { text: `Sonuç: ${score} / ${qs.length}` }),
            wrong.length ? el('div', { class: 'sign-gallery' }, wrong.map((s) => el('div', { class: 'sign-item' }, [signCanvas(s.kind), el('div', { html: `<b>${esc(s.name)}</b><small>${esc(s.desc)}</small>` })]))) : el('p', { text: 'Tüm levhaları doğru tanıdınız.' }),
            el('div', { class: 'actions' }, [button('Levha listesi', '', home), button('Yeniden dene', 'primary', start)]),
          ])
        );
        return;
      }
      const q = qs[i];
      const face = signCanvas(q.sign.kind);
      face.className = 'quiz-face';
      const info = el('p', { class: 'quiz-info', text: 'Bu levha ne anlama geliyor?' });
      const next = button(i + 1 < qs.length ? 'Sonraki' : 'Sonucu gör', 'primary', () => {
        i++;
        show();
      });
      next.disabled = true;
      const opts = el('div', { class: 'quiz-opts' });
      for (const o of q.options) {
        const b = button(o.name, '', () => {
          const ok = o === q.sign;
          if (!ok) wrong.push(q.sign);
          [...opts.children].forEach((c, k) => {
            (c as HTMLButtonElement).disabled = true;
            if (q.options[k] === q.sign) c.classList.add('ok');
          });
          if (!ok) b.classList.add('no');
          info.textContent = `${ok ? '✓ Doğru. ' : `✗ Doğru cevap: ${q.sign.name}. `}${q.sign.desc}`;
          next.disabled = false;
          next.focus();
        });
        opts.append(b);
      }
      root.replaceChildren(el('div', { class: 'card quiz-card' }, [el('small', { class: 'muted', text: `Soru ${i + 1} / ${qs.length}` }), face, info, opts, next]));
    };
    show();
  };
  home();
  return root;
}
