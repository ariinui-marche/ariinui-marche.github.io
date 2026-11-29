// Semaines à venir du calendrier : le flux gratuit ForexFactory ne couvre que sa semaine en cours.
// Au-delà (data/eco-calendar.json → ffWeek.end), les annonces à fort impact viennent de data/tv-events.json
// (TradingView), marquées src:'tv'. Elles sont entièrement régénérées à chaque passage, puis remplacées par
// ForexFactory quand sa semaine arrive (voir fetch-data.mjs). CHARTS et l'EA MT5 les ignorent (ils lisent déjà TradingView).
import { readFile, writeFile } from 'node:fs/promises';

const file = JSON.parse(await readFile('data/eco-calendar.json', 'utf-8'));
const end = Date.parse(file.ffWeek?.end);
if (!end) throw new Error('ffWeek.end absent : calendrier inchangé');

const tv = JSON.parse(await readFile('data/tv-events.json', 'utf-8')).events || [];
const provisional = tv
  .filter((a) => a[0] * 1000 >= end)
  .map((a) => ({ title: a[2], country: a[1], date: new Date(a[0] * 1000).toISOString(), impact: 'High', forecast: a[4] || '', previous: a[5] || '', actual: a[3] || '', src: 'tv' }));
if (!provisional.length) throw new Error('Aucune annonce TradingView après la semaine ForexFactory : calendrier inchangé');

const kept = file.events.filter((e) => Date.parse(e.date) < end);
const removed = file.events.length - kept.length;
file.events = [...kept, ...provisional].sort((a, b) => new Date(a.date) - new Date(b.date));
await writeFile('data/eco-calendar.json', JSON.stringify(file, null, 2));
console.log(`Après ${file.ffWeek.end} : ${removed} annonce(s) remplacée(s) par ${provisional.length} annonce(s) TradingView`);
