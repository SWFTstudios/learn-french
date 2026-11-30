// Moving vocabulary in and out: export what you've learned as a spreadsheet, or bring a
// word list from somewhere else (a CSV from a spreadsheet, an Anki export, a text file with one
// word per line) and let the app work out where you are from it.

import { state, save, importData, touchSettings, today } from './store.js';
import { vocabCsv, readWordList, importWordList, vocabSize } from './vocab.js';
import { esc, sheet, toast, plural } from './ui.js';

export function download(name, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function exportVocabulary() {
  if (!vocabSize()) return toast('No words yet. Chat or import a list first.');
  download(`parlons-vocabulary-${today()}.csv`, vocabCsv(), 'text/csv');
}

const MAX_FILE = 2 * 1024 * 1024;

export async function importFromFile(file) {
  if (!file) return;
  if (file.size > MAX_FILE) return toast('That file is too large (2 MB limit).');
  const text = await file.text();
  // A backup made by this app: restore it.
  if (/^\s*\{/.test(text)) {
    try {
      importData(text);
      return toast('Backup restored.');
    } catch (err) {
      return toast(err.message || 'That file couldn’t be read.');
    }
  }
  const entries = readWordList(text);
  if (!entries.length) return toast('No words found. Use one word or phrase per line, or a CSV with a “french” column.');
  const r = importWordList(entries);
  const current = state.settings.level;
  sheet(
    `<h3>Word list added</h3>
     <p>${plural(r.newWords, 'new word')} added from ${plural(r.entries, 'entry', 'entries')}. You now have <strong>${r.total.toLocaleString()}</strong> words in your vocabulary${r.notebook ? `, and ${plural(r.notebook, 'phrase')} with meanings went to your notebook to practise` : ''}.</p>
     <p>Based on that, a good starting level is <strong>${esc(r.suggestedLevel)}</strong>.${r.suggestedLevel === current ? ' That’s what you already have.' : ` You’re set to ${esc(current)} now.`} It’s a rough guide; the placement conversation is the real test.</p>
     <div class="row-actions">
       ${r.suggestedLevel === current ? '' : `<button class="btn primary" data-level="${esc(r.suggestedLevel)}">Use ${esc(r.suggestedLevel)}</button>`}
       <button class="btn" data-close>${r.suggestedLevel === current ? 'Done' : `Keep ${esc(current)}`}</button>
     </div>`,
    {
      onMount: (el, close) =>
        el.querySelector('[data-level]')?.addEventListener('click', (e) => {
          state.settings.level = e.currentTarget.dataset.level;
          touchSettings();
          save();
          toast(`Level set to ${state.settings.level}.`);
          close();
        }),
    },
  );
}
