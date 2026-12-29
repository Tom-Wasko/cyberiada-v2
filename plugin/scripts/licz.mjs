// Czyste liczenie kosztu, bez importów Node: używa go też panel /sonnet, który działa poza Node.

// USD za 1 mln tokenów.
const OPUS = { wejscie: 4, zapis5m: 5, zapis1h: 8, odczyt: 0.20, wyjscie: 20 };
const SONNET = { wejscie: 2, zapis5m: 2.50, zapis1h: 4, odczyt: 0.10, wyjscie: 10 };
const HAIKU = { wejscie: 0.10, zapis5m: 0.125, zapis1h: 0.20, odczyt: 0.01, wyjscie: 0.50, prog: 100000, mnoznik: 5 };

export const CENY = {
  'opus-5-5': OPUS, 'opus-5-6': OPUS,
  'sonnet-5-5': SONNET, 'sonnet-5-6': SONNET,
  'haiku-5-5': HAIKU,
};

const POLA = ['odpowiedzi', 'wejscie', 'zapis5m', 'zapis1h', 'odczyt', 'wyjscie'];

export function cennik(model) {
  const nazwa = String(model).replace(/^claude-/, '').replace(/-\d{8}$/, '');
  return Object.hasOwn(CENY, nazwa) ? CENY[nazwa] : null;
}

function tokeny(u) {
  const c = u.cache_creation;
  return {
    odpowiedzi: 1,
    wejscie: u.input_tokens || 0,
    zapis5m: (c ? c.ephemeral_5m_input_tokens : u.cache_creation_input_tokens) || 0,
    zapis1h: c?.ephemeral_1h_input_tokens || 0,
    odczyt: u.cache_read_input_tokens || 0,
    wyjscie: u.output_tokens || 0,
  };
}

function koszt(t, c) {
  const prompt = t.wejscie + t.odczyt + t.zapis5m + t.zapis1h;
  const razy = c.prog && prompt > c.prog ? c.mnoznik : 1;
  return razy * (t.wejscie * c.wejscie + t.zapis5m * c.zapis5m + t.zapis1h * c.zapis1h
    + t.odczyt * c.odczyt + t.wyjscie * c.wyjscie) / 1e6;
}

// Czysta funkcja: z wierszy zapisu (obiektów) liczy zużycie na model.
// Jedna odpowiedź to jedno message.id; liczy się jej ostatni wiersz.
export function policz(wiersze, { od = null, do: koniec = null } = {}) {
  const odpowiedzi = new Map();
  for (const w of wiersze) {
    const m = w?.message;
    if (w?.type !== 'assistant' || !m?.usage || m.model === '<synthetic>') continue;
    odpowiedzi.set(m.id ?? w, w);
  }
  const min = od === null ? -Infinity : Date.parse(od);
  const max = koniec === null ? Infinity : Date.parse(koniec);
  const modele = new Map();
  let pierwsza = Infinity, ostatnia = -Infinity;
  for (const w of odpowiedzi.values()) {
    const czas = Date.parse(w.timestamp);
    // Wiersz bez czasu nie mieści się w żadnym zadanym przedziale.
    if (Number.isNaN(czas) ? od !== null || koniec !== null : czas < min || czas > max) continue;
    if (!Number.isNaN(czas)) { pierwsza = Math.min(pierwsza, czas); ostatnia = Math.max(ostatnia, czas); }
    const { model = '?', usage } = w.message;
    const c = cennik(model);
    let s = modele.get(model);
    if (!s) modele.set(model, s = { model, ...Object.fromEntries(POLA.map((p) => [p, 0])), usd: c ? 0 : null });
    const t = tokeny(usage);
    for (const p of POLA) s[p] += t[p];
    if (c) s.usd += koszt(t, c);
  }
  const lista = [...modele.values()].sort((a, b) => a.model.localeCompare(b.model));
  return {
    modele: lista,
    usd: lista.reduce((suma, s) => suma + (s.usd ?? 0), 0),
    nieznane: lista.filter((s) => s.usd === null).map((s) => s.model),
    pierwsza: pierwsza === Infinity ? null : new Date(pierwsza).toISOString(),
    ostatnia: ostatnia === -Infinity ? null : new Date(ostatnia).toISOString(),
  };
}
