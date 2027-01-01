/* Adapted from Uvi (https://github.com/uviapp/uvi/blob/main/src/main/agent/text-chunker.ts).
MIT License

Copyright (c) 2026 Eldar Latypov

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
// ============================================
// TEXT CHUNKER — LLM-стрим → проговариваемые куски (main)
// ============================================
// Собираем фрагменты потока LLM в законченные фразы для TTS. Это позволяет
// начинать синтез до окончания ответа.
//
// LANGUAGE-AGNOSTIC: границы предложений — из Intl.Segmenter (есть в Node),
// Unicode-aware и понимает письменности без пробелов (CJK). Широкий набор
// пунктуации — фолбэк, когда Segmenter недоступен, и для клаузного среза.

// Единый источник «что считается границей» в тексте: этими же классами пользуется
// wake-word гейт (кандидаты адресации внутри длинного сегмента).
export const SENTENCE_END = /[.!?…。！？‥।॥։؟۔]/;
export const CLAUSE_END = /[,;:—–、，；：]/;

export interface TextChunkerOptions {
  minChars?: number;
  firstChunkMinChars?: number;
  firstChunkAtClause?: boolean;
  maxChars?: number;
}

export class TextChunker {
  private readonly minChars: number;
  private readonly firstChunkMinChars: number;
  private readonly firstChunkAtClause: boolean;
  private readonly maxChars: number;

  private buffer = '';
  private emittedFirst = false;

  private readonly segmenter: Intl.Segmenter | null;

  constructor(opts: TextChunkerOptions = {}) {
    this.minChars = opts.minChars ?? 24;
    this.firstChunkMinChars = opts.firstChunkMinChars ?? 12;
    this.firstChunkAtClause = opts.firstChunkAtClause ?? false;
    this.maxChars = opts.maxChars ?? 180;

    this.segmenter =
      typeof Intl !== 'undefined' && Intl.Segmenter
        ? new Intl.Segmenter(undefined, { granularity: 'sentence' })
        : null;
  }

  // Скормить кусок стримового текста; возвращает массив новых готовых чанков.
  push(delta: string): string[] {
    if (!delta) return [];
    this.buffer += delta;
    return this.drain();
  }

  // Конец стрима: вернуть весь оставшийся проговариваемый текст (может быть пусто).
  flush(): string[] {
    const rest = this.buffer.trim();
    this.buffer = '';
    if (!rest) return [];
    this.emittedFirst = true;
    return [rest];
  }

  private drain(): string[] {
    const out: string[] = [];
    let chunk: string | null;
    while ((chunk = this.takeOne()) !== null) out.push(chunk);
    return out;
  }

  private takeOne(): string | null {
    const min = this.emittedFirst ? this.minChars : this.firstChunkMinChars;

    let cut = this.sentenceCut(min);

    if (!this.emittedFirst && this.firstChunkAtClause) {
      const clause = this.clauseCutForward(min);
      if (clause > 0 && (cut === 0 || clause < cut)) cut = clause;
    }

    if (cut > 0) {
      const piece = this.buffer.slice(0, cut).trim();
      this.buffer = this.buffer.slice(cut);
      if (piece) {
        this.emittedFirst = true;
        return piece;
      }
    }

    if (this.buffer.length >= this.maxChars) {
      const clauseCut = this.clauseCut(this.maxChars);
      const at = clauseCut >= min ? clauseCut : this.maxChars;
      const piece = this.buffer.slice(0, at).trim();
      this.buffer = this.buffer.slice(at);
      if (piece) {
        this.emittedFirst = true;
        return piece;
      }
    }

    return null;
  }

  private sentenceCut(min: number): number {
    if (this.segmenter) {
      const segs = [...this.segmenter.segment(this.buffer)];
      for (let k = 0; k < segs.length; k++) {
        const { segment, index } = segs[k];
        const end = index + segment.length;
        const isLast = k === segs.length - 1;
        const complete =
          !isLast || (SENTENCE_END.test(segment.trimEnd().slice(-1)) && /\s$/.test(segment));
        if (!complete) break;
        if (end >= min) return end;
      }
      return 0;
    }

    for (let i = 0; i < this.buffer.length; i++) {
      if (!SENTENCE_END.test(this.buffer[i])) continue;
      const next = this.buffer[i + 1];
      if ((next === undefined || /\s/.test(next)) && i + 1 >= min) return i + 1;
    }
    return 0;
  }

  private clauseCut(limit: number): number {
    const end = Math.min(limit, this.buffer.length);
    for (let i = end - 1; i > 0; i--) {
      if (CLAUSE_END.test(this.buffer[i])) return i + 1;
    }
    return 0;
  }

  private clauseCutForward(min: number): number {
    for (let i = Math.max(min - 1, 0); i < this.buffer.length; i++) {
      if (CLAUSE_END.test(this.buffer[i])) return i + 1;
    }
    return 0;
  }
}

