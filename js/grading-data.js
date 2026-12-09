// Grading data shared by the grading sheets (gradings.js) and the printouts (paper.js, print.html):
// the areas marked, results, the marking scale and minimums, and the syllabus by grade.
import { esc } from './common.js';

export const AREAS = [
  { key: 'kihon', label: 'Kihon', short: 'Kihon' },
  { key: 'kicks', label: 'Kihon kicks', short: 'Kicks' },
  { key: 'kata', label: 'Kata', short: 'Kata' },
  { key: 'kumite', label: 'Kumite', short: 'Kumite' },
  { key: 'supp', label: 'Supplementary', short: 'Supp.' },
];
export const RESULTS = { CP: 'Conditional pass', P: 'Pass', M: 'Merit', D: 'Distinction', F: 'Fail' };

// Marks are out of 5, to any point Sensei chooses (e.g. 3.25), up to two decimal places.
export const MAX_MARK = 5;

// The lowest mark (out of 5) a student should get in each area, by the belt they're grading for:
// white to orange 2.5, yellow to green 3, purple to brown 3.5, brown stripes 3.5, black belt 4.
export const MINIMUM = { none: 2.5, red: 2.5, orange: 2.5, yellow: 3, green: 3, purple: 3.5, purple1: 3.5, brown: 3.5, brown1: 3.5, brown2: 3.5, dan: 4, nidan: 4 };
export const MINIMUM_BANDS = [['White to orange', 2.5], ['Yellow to green', 3], ['Purple to brown', 3.5], ['Brown stripes and above', 3.5], ['Black belt and Nidan', 4]];

// The syllabus from the grading sheet's headings, coloured as on the sheet: each technique (or part
// of one) is in the colour of the belt it belongs to. [belt, text] pieces, in the sheet's order.
export const BELT_COLOURS = { red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', purple: 'Purple', brown: 'Brown', black: 'Black', nidan: 'Nidan', all: 'All grades' };
export const SYLLABUS = [
  { area: 'Kihon', note: 'Kihon or kihon combinations', items: [
    [['red', 'Oi '], ['orange', 'Zuki'], ['green', ' / Sanbon'], ['purple', ' Zuki']],
    [['red', 'Gy'], ['orange', 'aku'], ['red', ' '], ['yellow', 'Zuki'], ['green', ' / Kizami '], ['purple', 'Zuki']],
    [['red', 'Age '], ['orange', 'Uke / '], ['purple', 'front-leg Mae Geri / '], ['yellow', 'Gyaku '], ['green', 'Zuki']],
    [['red', 'Ude Uke'], ['purple', ' / Empi in Kiba Dachi / Uraken'], ['green', ' (Gyaku Zuki)']],
    [['red', 'Uchi Uke'], ['purple', ' / Kizami Zuki Jodan'], ['green', ' / Gyaku Zuki']],
    [['red', 'Gedan Barai'], ['yellow', ' / Gyaku Zuki']],
    [['orange', 'Shuto Uke in Kokutsu Dachi / '], ['purple', 'front-leg Mae Geri'], ['green', ' / Nukite in Zenkutsu Dachi']],
    [['purple', 'Kakiwake Uke (forward), '], ['green', 'Haiwan Uke (back)']],
    [['nidan', 'From Jiyu no Kamae: Mae Geri / Mawashi Geri / Shuto Uchi / Gyaku Zuki · Kizami Zuki / Mae Geri / Jun Zuki · moving back: Age Uke / front-leg Mawashi Geri / Uraken / Gyaku Zuki / Jun Zuki · any combination of your choice']],
    [['nidan', 'From Fudo Dachi: Oi Zuki · Sanbon Zuki (forward and back, changing between Fudo and Zenkutsu Dachi) · posture testing']],
    [['nidan', 'From Zenkutsu Dachi, double blocks: Uchi Uke / Gedan Barai / Age Uke / Ude Uke / Haiwan Uke / Shuto Uke (Nukite)']],
  ] },
  { area: 'Kicks', note: 'Kihon kicks', items: [
    [['red', 'Mae'], ['green', ' Geri / '], ['purple', 'Ren Mae Geri']],
    [['red', 'Keage Geri']],
    [['orange', 'Mawashi & Kekomi Geri']],
    [['brown', 'Mikazuki & Ushiro Geri']],
    [['nidan', 'Mae Geri / Keage Geri · Mawashi Geri, Yoko Kekomi Geri · Mikazuki Geri / Ushiro Uchi Mikazuki Geri / Ushiro Geri · Ashi Barai / Ushiro Ashi Barai · any jump kick of your choice']],
  ] },
  { area: 'Kata', items: [
    [['red', 'Taikyoku Shodan / '], ['orange', 'Sandan & Heian Shodan'], ['yellow', ' / Nidan'], ['green', ' / Sandan / '], ['purple', 'Yondan / Godan, '], ['brown', 'Tekki Shodan, Bassai Dai'], ['black', ' / Kanku Dai, optional kata']],
    [['nidan', 'Mandatory (at least two): Enpi, Koryu Shaolin Kata, Tensho, Jion, Jiin, Jitte · optional: Bassai Sho, Kanku Sho, Gankaku · basic bunkai from any Shodan kata']],
  ] },
  { area: 'Kumite', items: [
    [['red', 'Gohon'], ['orange', ' / Sanbon / '], ['yellow', 'Kihon '], ['purple', 'or Kaeshi '], ['green', 'Ippon'], ['yellow', ' Kumite']],
    [['yellow', 'Kihon Ippon Kumite ('], ['green', 'set kumite) – Jodan 1–3, '], ['purple', '1–5,'], ['green', ' Chudan 1–3,'], ['purple', ' 1–5, '], ['brown', 'Gedan 1–6, Kekomi / Mawashi 1–3']],
    [['brown', 'Set kumite in Jiyu form & Jiyu Kumite']],
    [['nidan', 'Jiyu Ippon Kumite: Jodan 1–6, Chudan 1–6, kicks (Mae Geri, Mawashi Geri 1–4 & Ushiro Geri 1–3) · Okuri Jiyu Ippon Kumite (follow-through free one-step) · Jiyu Kumite (free sparring in various formats)']],
  ] },
  { area: 'Theory & CPD', note: 'Nidan', items: [
    [['nidan', 'Essay: your interpretation of Go no sen, Sen no sen & Sen sen no sen, and the importance of these Budo strategies in your karate']],
    [['nidan', 'Niju Kun & Shu-Ha-Ri: their importance and significance (a short essay, with personal examples)']],
    [['nidan', 'Development plan (CPD): your training plan, other martial arts studies, and future goals']],
    [['nidan', 'Dojo support: raising awareness, and mentoring juniors']],
    [['nidan', 'Compulsory reading: Black Belt Karate, and Kodo: Ancient Ways. Recommended: Complete Kumite & Kata. Show continued research and discuss it with Sensei.']],
  ] },
  { area: 'Supplementary', items: [
    [['all', 'Stances & terminology']],
    [['all', 'Etiquette & spirit']],
    [['all', 'Theory']],
  ] },
];
// From the Shodan to Nidan syllabus summary sheet: the Jiyu Ippon Kumite combinations.
export const NIDAN_KUMITE = [
  ['Jodan 1', 'Jodan Oi Zuki', 'Side step 45 degrees into Zenkutsu Dachi with Shuto arm and Gyaku Zuki counter strike'],
  ['Jodan 2', 'Jodan Oi Zuki', 'Tate Shuto Uke (brush to side) in Zenkutsu Dachi / Gyaku Zuki in Zenkutsu Dachi (same time)'],
  ['Jodan 3', 'Jodan Oi Zuki', '(Swap stance) Age Uke / front-leg Mawashi Geri / Gyaku Zuki in Zenkutsu Dachi'],
  ['Jodan 4', 'Jodan Oi Zuki', 'Taisho Uke / Taisho Uke in Zenkutsu Dachi (swinging motion in one position)'],
  ['Jodan 5', 'Jodan Oi Zuki', 'Jumping front-leg Mae Geri and same-time Uraken strike (switch legs when striking at a slight angle)'],
  ['Jodan 6', 'Jodan Oi Zuki', 'Create your own Jodan number 6 based on research and experience'],
  ['Chudan 1', 'Chudan Oi Zuki', 'Ude Uke / Gyaku Zuki in Zenkutsu Dachi moving backwards at 45 degrees'],
  ['Chudan 2', 'Chudan Oi Zuki', 'Step back Gyaku Gedan Uke open hand / lunge forward with a counter Uraken strike'],
  ['Chudan 3', 'Chudan Oi Zuki', 'Rotate and step into 45 degrees sideways / Chudan Gyaku Zuki (same time)'],
  ['Chudan 4', 'Chudan Oi Zuki', 'Same-time front-leg Mae Geri / Chudan counter strike in Zenkutsu Dachi (move from Jiin kata)'],
  ['Chudan 5', 'Chudan Oi Zuki', 'Step forward Gyaku Gedan Uke / hook the arm / right-leg Uchi Mawashi Geri / land in position to back sweep Ushiro Ashi Barai'],
  ['Chudan 6', 'Chudan Oi Zuki', 'Create your own Chudan number 6 based on research and experience'],
  ['Mae Geri 1', 'Gedan Mae Geri', 'Gedan Barai / Gyaku Zuki at a 45-degree angle (same time)'],
  ['Mae Geri 2', 'Gedan Mae Geri', 'Switch Gedan Barai at 45 degrees / Jodan Kizami Zuki'],
  ['Mae Geri 3', 'Gedan Mae Geri', 'Gedan Juji Uke / Jodan Shuto Uchi moving around your opponent (same time)'],
  ['Mae Geri 4', 'Gedan Mae Geri', 'Gedan Barai stepping to the front corner and rotate around / Gyaku Zuki'],
  ['Mawashi Geri 1', 'Jodan Mawashi Geri', 'Jodan Haiwan Uke at 45 degrees in Zenkutsu Dachi / Gyaku Zuki (same time, must side step 90 degrees)'],
  ['Mawashi Geri 2', 'Jodan Mawashi Geri', 'Follow-through strike Kizami Zuki Heiko / Shuto Uchi (same-time strike moving around your opponent)'],
  ['Mawashi Geri 3', 'Jodan Mawashi Geri', 'Block double Jodan Haiwan Uke in-step / Mawashi Geri (same time)'],
  ['Yoko Kekomi 1', 'Chudan Kekomi Geri', 'Ude Uke in Zenkutsu Dachi at a 45-degree angle / Gyaku Zuki'],
  ['Yoko Kekomi 2', 'Chudan Kekomi Geri', 'Stepping back at an angle / double Haiwan Uke / Jodan Haito Uchi'],
  ['Yoko Kekomi 3', 'Chudan Kekomi Geri', 'Haiwan Uke in Zenkutsu Dachi stepping forward / rotating into Yoko Empi Uchi in Kiba Dachi (same time, then pull back again)'],
  ['Ushiro Geri 1', 'Chudan Ushiro Geri', 'Gedan Uke in Zenkutsu Dachi at a 45-degree angle stepping to the side / Kizami Zuki'],
  ['Ushiro Geri 2', 'Chudan Ushiro Geri', 'Stepping forward into the opponent at the same time as the attack and clasp the body for a take-down / Ashi Barai'],
  ['Ushiro Geri 3', 'Chudan Ushiro Geri', 'Ude Uke and counter attack with Ushiro Geri (same time)'],
];
export function syllabusHTML() {
  return `<div class="syl-key" role="group" aria-label="Show one belt’s syllabus">${Object.entries(BELT_COLOURS).map(([k, v]) =>
    `<button type="button" class="syl-belt" data-sylbelt="${k}" aria-pressed="false"><span class="syl-dot b-${k}"></span>${v}</button>`).join('')}</div>
    <dl class="syl-areas">${SYLLABUS.map(g => `<dt>${g.area}${g.note ? `<small>${g.note}</small>` : ''}</dt><dd><ul>${g.items.map(it =>
      `<li>${it.map(([b, t]) => `<span class="syl-t b-${b}">${esc(t)}</span>`).join('')}</li>`).join('')}</ul></dd>`).join('')}</dl>
    <p class="muted fine">As on the grading sheet: each technique is in the colour of the belt it’s for. Tap a belt to show only its syllabus. Nidan applicants should show a superior, well-rooted form of kihon, and train for at least two full years after Shodan.</p>
    <details class="syl-combos"><summary>Nidan Jiyu Ippon Kumite combinations</summary>
      <p class="muted fine">Tai sabaki (体捌き) means whole-body movement, or repositioning. Source: Mastering Shotokan Karate-Do (25:29 to 37:21).</p>
      <div class="table-wrap"><table class="students syl-table"><thead><tr><th>No.</th><th>Attack</th><th>Defence</th></tr></thead><tbody>
      ${NIDAN_KUMITE.map(([n, a, d]) => `<tr><td data-th="No."><b>${esc(n)}</b></td><td data-th="Attack">${esc(a)}</td><td data-th="Defence">${esc(d)}</td></tr>`).join('')}
      </tbody></table></div>
    </details>`;
}
