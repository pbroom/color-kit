/**
 * CSS Color 4 named colors (148 keywords plus `transparent`), packed to keep
 * the bundle small. https://www.w3.org/TR/css-color-4/#named-colors
 *
 * `NAMES` lists the 141 distinct keywords in alphabetical order, each written
 * as one digit (how many leading letters it shares with the previous name)
 * followed by the rest of the name: `0aliceblue1ntiquewhite` decodes to
 * `aliceblue`, `antiquewhite`. `VALUES` holds each keyword's `rrggbb` bytes in
 * the same order, three apiece, in base64 (it gzips smaller than hex next to
 * the base64 conversion matrices). The seven `*grey` spellings are folded
 * onto their `*gray` twins at lookup time, and `transparent` is added on its
 * own because it is the only keyword with an alpha channel.
 *
 * The table is decoded into a `Map` on first use, so importing this module
 * costs nothing until a keyword is looked up.
 */
const NAMES =
  '0aliceblue1ntiquewhite1qua4marine1zure0beige1isque1lack3nchedalm' +
  'ond2ue4violet1rown1urlywood0cadetblue1hartreuse2ocolate1oral3nfl' +
  'owerblue4silk1rimson1yan0darkblue4cyan4goldenrod5ray6een4khaki4m' +
  'agenta4olivegreen5range6chid4red4salmon5eagreen5lateblue9gray4tu' +
  'rquoise4violet1eeppink4skyblue1imgray1odgerblue0firebrick1loralw' +
  'hite1orestgreen1uchsia0gainsboro1hostwhite1old4enrod1ray2een5yel' +
  'low0honeydew2tpink0indianred4go1vory0khaki0lavender8blush2wngree' +
  'n1emonchiffon1ightblue5coral6yan5goldenrodyellow6ray7een5pink5sa' +
  'lmon6eagreen6kyblue6lategray6teelblue5yellow2me4green2nen0magent' +
  'a2roon1ediumaquamarine6blue6orchid6purple6seagreen7lateblue7prin' +
  'ggreen6turquoise6violetred1idnightblue2ntcream2styrose1occasin0n' +
  'avajowhite3y0oldlace2ive5drab1range6red2chid0palegoldenrod5reen4' +
  'turquoise4violetred2payawhip1eachpuff2ru1ink1lum1owderblue1urple' +
  '0rebeccapurple2d1osybrown2yalblue0saddlebrown2lmon2ndybrown1eagr' +
  'een3shell1ienna2lver1kyblue1lateblue5gray1now1pringgreen1teelblu' +
  'e0tan1eal1histle1omato1urquoise0violet0wheat2ite5smoke0yellow6gr' +
  'een';

const VALUES =
  '8Pj/+uvXAP//f//U8P//9fXc/+TEAAAA/+vNAAD/iivipSoq3riHX56gf/8A0mke' +
  '/39QZJXt//jc3BQ8AP//AACLAIuLuIYLqampAGQAvbdriwCLVWsv/4wAmTLMiwAA' +
  '6ZZ6j7yPSD2LL09PAM7RlADT/xSTAL//aWlpHpD/siIi//rwIosi/wD/3Nzc+Pj/' +
  '/9cA2qUggICAAIAArf8v8P/w/2m0zVxcSwCC///w8OaM5ub6//D1fPwA//rNrdjm' +
  '8ICA4P//+vrS09PTkO6Q/7bB/6B6ILKqh876d4iZsMTe///gAP8AMs0y+vDm/wD/' +
  'gAAAZs2qAADNulXTk3DbPLNxe2juAPqaSNHMxxWFGRlw9f/6/+Th/+S1/96tAACA' +
  '/fXmgIAAa44j/6UA/0UA2nDW7uiqmPuYr+7u23CT/+/V/9q5zYU//8DL3aDdsODm' +
  'gACAZjOZ/wAAvI+PQWnhi0UT+oBy9KRgLotX//XuoFItwMDAh87ralrNcICQ//r6' +
  'AP9/RoK00rSMAICA2L/Y/2NHQODQ7oLu9d6z////9fX1//8Ams0y';

let table: Map<string, string> | undefined;

/**
 * The decoded keyword table: lowercase `*gray` names (plus `transparent`)
 * to hex digits without `#`. Built once, on first call.
 *
 * @internal Exported for tests; use {@link namedColorHex} for lookups.
 */
export function namedColorTable(): ReadonlyMap<string, string> {
  if (!table) {
    table = new Map([['transparent', '0000']]);
    let hex = '';
    for (const byte of atob(VALUES)) {
      hex += byte.charCodeAt(0).toString(16).padStart(2, '0');
    }
    let name = '';
    let at = 0;
    for (const [, shared, rest] of NAMES.matchAll(/(\d)([a-z]+)/g)) {
      name = name.slice(0, +shared) + rest;
      table.set(name, hex.slice(at, (at += 6)));
    }
  }
  return table;
}

/**
 * Hex digits (no `#`) for a lowercase CSS named color, or `undefined` when
 * `name` is not one.
 */
export function namedColorHex(name: string): string | undefined {
  return namedColorTable().get(name.replace('grey', 'gray'));
}
