// Decklab — TCG Live Battle Log parser (ESM, bilingual EN + IT).
// English rules are validated at 100% on a 318-log corpus and kept verbatim.
// Italian rules added from a harvested IT grammar; the core walk is shared and
// language is auto-detected (EN "Setup"/"Turn # N - X's Turn" vs IT "Allestimento"/"Turno di X").

const COND = 'Asleep|Burned|Confused|Paralyzed|Poisoned';
const COND_IT = 'confus[oa]|addormentat[oa]|paralizzat[oa]|avvelenat[oa]|bruciat[oa]|scottat[oa]';

// Strip curly quotes + card set-ID parentheticals like (sv8_161): a lowercase token
// (letters/digits/_/-) with at least one digit. Card names are Title Case, so this never eats a name.
function normalizeRaw(raw) {
  return raw
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s*\(([a-z0-9_-]*[0-9][a-z0-9_-]*)\)\s*/g, ' ')
    .replace(/[ \t]{2,}/g, ' ');
}

function ev(type, fields) { return Object.assign({ type }, fields); }
function extractAddedCards(s) { return [...s.matchAll(/([^.]+?) was added to [^.]+?'s hand/g)].map((x) => x[1].trim()); }

const RULES_EN = [
  // --- coin / setup ---
  [/^(.+?) chose (heads|tails) for the opening coin flip$/, (m) => ev('coin_choose', { player: m[1], side: m[2] })],
  [/^(.+?) won the coin toss$/, (m) => ev('coin_win', { player: m[1] })],
  [/^(.+?) decided to go (first|second)$/, (m) => ev('go_order', { player: m[1], order: m[2] })],
  [/^(.+?) flipped a coin and it landed on (heads|tails)$/, (m) => ev('coin_flip', { player: m[1], result: m[2] })],
  [/^(.+?) flipped (\d+) coins?, and (\d+) landed on heads$/, (m) => ev('coin_flip_multi', { player: m[1], coins: Number(m[2]), heads: Number(m[3]) })],
  // --- mulligan (before generic draw) ---
  [/^(.+?) took a mulligan$/, (m) => ev('mulligan', { player: m[1], count: 1 })],
  [/^(.+?) took (\d+) mulligans$/, (m) => ev('mulligan', { player: m[1], count: Number(m[2]) })],
  [/^Cards revealed from Mulligan (\d+)$/, (m, s) => ev('mulligan_reveal', { n: Number(m[1]), known: s.cards.length > 0 })],
  [/^(.+?) drew (\d+) more cards? because (.+?) took at least (\d+) mulligans?$/, (m) => ev('mulligan_bonus_draw', { player: m[1], count: Number(m[2]), because: m[3] })],
  // --- draws ---
  [/^(.+?) drew (\d+) cards for the opening hand$/, (m, s) => ev('draw_opening', { player: m[1], count: Number(m[2]), known: s.cards.length > 0 })],
  [/^(\d+) drawn cards$/, (m) => ev('draw_detail', { count: Number(m[1]) })],
  [/^(.+?) drew a card$/, (m) => ev('draw', { player: m[1], count: 1, known: false })],
  [/^(.+?) drew (\d+) cards and played (?:it|them) to the Bench$/, (m, s) => ev('draw_to_bench', { player: m[1], count: Number(m[2]), known: s.cards.length > 0 })],
  [/^(.+?) drew (.+?) and played (?:it|them) to the Bench$/, (m) => ev('draw_to_bench', { player: m[1], count: 1, known: true, card: m[2] })],
  [/^(.+?) drew (\d+) cards$/, (m, s) => ev('draw', { player: m[1], count: Number(m[2]), known: s.cards.length > 0 })],
  [/^(.+?) drew (.+?)$/, (m) => ev('draw', { player: m[1], count: 1, known: true, card: m[2] })],
  // --- plays / attach / evolve / retreat ---
  [/^(.+?) played (.+?) to the (Active Spot|Bench|Stadium spot)$/, (m) => ev('play', { player: m[1], card: m[2], to: m[3] })],
  [/^(.+?) played (.+?)$/, (m) => ev('play_trainer', { player: m[1], card: m[2] })],
  [/^(.+?) attached (.+?) to (.+?) (in the Active Spot|on the Bench)$/, (m) => ev('attach', { player: m[1], card: m[2], target: m[3], where: m[4] })],
  [/^(.+?) evolved (.+?) to (.+?) (on the Bench|in the Active Spot)$/, (m) => ev('evolve', { player: m[1], from: m[2], to: m[3], where: m[4] })],
  [/^(.+?) devolved (?:.+?)'s (.+?) to (.+?) (on the Bench|in the Active Spot)$/, (m) => ev('devolve', { player: m[1], from: m[2], to: m[3], where: m[4] })],
  [/^(.+?) retreated (.+?) to the Bench$/, (m) => ev('retreat', { player: m[1], pokemon: m[2] })],
  // --- attacks / abilities ---
  [/^(.+?)'s (.+?) used ([^.]+?) on (.+?) for (\d+) damage/, (m) => ev('attack', { player: m[1], pokemon: m[2], move: m[3], target: m[4], damage: Number(m[5]) })],
  [/^(.+?)'s (.+?) took (\d+) more damage because of (.+?) Weakness$/, (m) => ev('weakness_bonus', { player: m[1], pokemon: m[2], damage: Number(m[3]), weakness: m[4] })],
  [new RegExp("^(.+?)'s (.+?) used its (.+?) Ability$"), (m) => ev('ability', { player: m[1], pokemon: m[2], move: m[3] })],
  [/^(.+?)'s (.+?) used (.+?)$/, (m) => ev('ability', { player: m[1], pokemon: m[2], move: m[3] })],
  // --- special conditions ---
  [new RegExp("^(.+?)'s (.+?) is now in the Active Spot$"), (m) => ev('now_active', { player: m[1], pokemon: m[2] })],
  [new RegExp("^(.+?)'s (.+?) is now (" + COND + ")$"), (m) => ev('condition_applied', { player: m[1], pokemon: m[2], condition: m[3] })],
  [new RegExp("^(.+?)'s (.+?) is no longer (" + COND + ")$"), (m) => ev('condition_removed', { player: m[1], pokemon: m[2], condition: m[3] })],
  [/^Pok[ée]mon Checkup$/, () => ev('checkup', {})],
  [new RegExp("^(\\d+) damage counters? (?:was|were) placed on (.+?) for the Special Condition (" + COND + ")$"), (m) => ev('condition_damage', { n: Number(m[1]), target: m[2], condition: m[3] })],
  [new RegExp("^(.+?)'s (.+?) took (\\d+) damage because it was (" + COND + ")$"), (m) => ev('condition_damage', { player: m[1], pokemon: m[2], n: Number(m[3]), condition: m[4] })],
  [/^(.+?)'s (.+?) took (\d+) damage$/, (m) => ev('damage_taken', { player: m[1], pokemon: m[2], damage: Number(m[3]) })],
  // --- state changes ---
  [new RegExp("^(.+?)'s (.+?) was switched with (.+?) to become the Active Pok[ée]mon$"), (m) => ev('switch', { player: m[1], from: m[2], to: m[3] })],
  [/^(.+?)'s (.+?) was Knocked Out!$/, (m) => ev('ko', { player: m[1], pokemon: m[2] })],
  [/^(.+?) put a damage counter on (.+?)$/, (m) => ev('damage_counters', { player: m[1], n: 1, target: m[2] })],
  [/^(.+?) put (\d+) damage counters on (.+?)$/, (m) => ev('damage_counters', { player: m[1], n: Number(m[2]), target: m[3] })],
  [/^(.+?) moved (\d+|a) damage counters? from (.+?) to (.+?)$/, (m) => ev('move_damage_counters', { player: m[1], n: m[2] === 'a' ? 1 : Number(m[2]), from: m[3], to: m[4] })],
  [/^(.+?)'s (.+?) healed for (\d+)$/, (m) => ev('heal', { player: m[1], pokemon: m[2], amount: Number(m[3]) })],
  [/^(.+?)'s (.+?) was healed for (\d+) damage$/, (m) => ev('heal', { player: m[1], pokemon: m[2], amount: Number(m[3]) })],
  [/^(.+?)'s (.+?) healed (\d+) damage$/, (m) => ev('heal', { player: m[1], pokemon: m[2], amount: Number(m[3]) })],
  // --- prizes / hand ---
  [/^(.+?) took a Prize card\. (.+)$/, (m) => ev('prize', { player: m[1], count: 1, revealed: extractAddedCards(m[2]) })],
  [/^(.+?) took (\d+) Prize cards\. (.+)$/, (m) => ev('prize', { player: m[1], count: Number(m[2]), revealed: extractAddedCards(m[3]) })],
  [/^(.+?) took a Prize card$/, (m) => ev('prize', { player: m[1], count: 1 })],
  [/^(.+?) took (\d+) Prize cards$/, (m) => ev('prize', { player: m[1], count: Number(m[2]) })],
  [/^A card was added to ([^.]+?)'s hand$/, (m) => ev('to_hand', { player: m[1], known: false })],
  [/^([^.]+?) was added to ([^.]+?)'s hand$/, (m) => ev('to_hand', { player: m[2], known: true, card: m[1] })],
  // --- zone moves ---
  [/^(.+?) moved (?:.+?)'s (\d+) cards to the Lost Zone$/, (m) => ev('to_lost_zone', { player: m[1], count: Number(m[2]) })],
  [/^(.+?) moved (?:.+?)'s (.+?) to the Lost Zone$/, (m) => ev('to_lost_zone', { player: m[1], card: m[2], count: 1 })],
  [new RegExp("^(.+?)'s (.+?) was moved to the Lost Zone$"), (m) => ev('to_lost_zone', { player: m[1], pokemon: m[2] })],
  [/^(.+?) moved (?:.+?)'s (\d+) cards to the discard pile$/, (m, s) => ev('moved_to_discard', { player: m[1], count: Number(m[2]), known: s.cards.length > 0 })],
  [/^(.+?) moved (?:.+?)'s (.+?) to the discard pile$/, (m) => ev('moved_to_discard', { player: m[1], card: m[2], count: 1 })],
  [/^(.+?) moved (?:.+?)'s (.+?) to the Bench$/, (m) => ev('move_to_bench', { player: m[1], card: m[2] })],
  [/^(.+?) moved (?:.+?)'s (.+?) to the Prize cards$/, (m) => ev('moved_to_prizes', { player: m[1], card: m[2] })],
  [/^(.+?) moved (?:.+?)'s (\d+) cards to their hand$/, (m, s) => ev('moved_to_hand', { player: m[1], count: Number(m[2]), known: s.cards.length > 0 })],
  [/^(.+?) moved (?:.+?)'s (.+?) to their hand$/, (m) => ev('moved_to_hand', { player: m[1], card: m[2], count: 1 })],
  // --- discards / shuffles / deck ops ---
  [/^(\d+) cards were discarded from (.+?)$/, (m, s) => ev('discard_from', { count: Number(m[1]), target: m[2], known: s.cards.length > 0 })],
  [/^(.+?) was discarded from (.+?)$/, (m) => ev('discard_from', { card: m[1], target: m[2], count: 1, known: true })],
  [/^(.+?) discarded (\d+) cards$/, (m, s) => ev('discard', { player: m[1], count: Number(m[2]), known: s.cards.length > 0 })],
  [/^(.+?) discarded (.+?)$/, (m) => ev('discard', { player: m[1], card: m[2], count: 1, known: true })],
  [/^(.+?) shuffled their deck$/, (m) => ev('shuffle_deck', { player: m[1] })],
  [/^(.+?) shuffled their hand$/, (m) => ev('shuffle_hand', { player: m[1] })],
  [/^(.+?) shuffled their cards$/, (m) => ev('shuffle_hand', { player: m[1] })],
  [/^(.+?) shuffled their Prize cards$/, (m) => ev('shuffle_prizes', { player: m[1] })],
  [/^(.+?) shuffled (\d+) cards into their deck$/, (m) => ev('shuffle_into_deck', { player: m[1], count: Number(m[2]) })],
  [/^(.+?) shuffled (.+?) into their deck$/, (m) => ev('shuffle_into_deck', { player: m[1], card: m[2], count: 1 })],
  [/^(.+?) put (\d+) cards on the bottom of their deck$/, (m) => ev('to_bottom', { player: m[1], count: Number(m[2]) })],
  [/^(.+?) put a card on the bottom of their deck$/, (m) => ev('to_bottom', { player: m[1], count: 1 })],
  [/^(.+?) put (.+?) on the bottom of their deck$/, (m) => ev('to_bottom', { player: m[1], card: m[2], count: 1 })],
  [/^(.+?) put (.+?) on top of their deck$/, (m) => ev('to_top', { player: m[1], card: m[2] })],
  [/^(.+?) moved (?:.+?)'s (\d+) cards to their deck$/, (m, s) => ev('to_deck', { player: m[1], count: Number(m[2]), known: s.cards.length > 0 })],
  [/^(.+?) moved (?:.+?)'s (.+?) to their deck$/, (m) => ev('to_deck', { player: m[1], card: m[2], count: 1 })],
  // --- turn / misc / game end ---
  [/^Damage breakdown:$/, () => ev('damage_breakdown', {})],
  [/^(.+?) didn't take an action in time$/, (m) => ev('inactive', { player: m[1] })],
  [/^Effects of (.+?) did not affect (.+?)$/, (m) => ev('effect_no_affect', { source: m[1], target: m[2] })],
  [/^Damage to (.+?) was prevented$/, (m) => ev('damage_prevented', { target: m[1] })],
  [/^(.+?) cannot be affected by (.+?)$/, (m) => ev('immune_note', { target: m[1], by: m[2] })],
  [/^(.+?) performed an action$/, (m) => ev('action', { player: m[1] })],
  [/^(.+?)'s (.+?)'s Tera effect was used$/, (m) => ev('tera_effect', { player: m[1], pokemon: m[2] })],
  [/^(.+?)'s (.+?) has recovered from all Special Conditions$/, (m) => ev('conditions_cleared', { player: m[1], pokemon: m[2] })],
  [/^(.+?) revealed (\d+) cards$/, (m, s) => ev('revealed', { player: m[1], count: Number(m[2]), known: s.cards.length > 0 })],
  [/^Entering Sudden Death$/, () => ev('sudden_death', {})],
  [/^(.+?) chose (.+?)$/, (m) => ev('chose', { player: m[1], choice: m[2] })],
  [/^(.+?) ended their turn$/, (m) => ev('end_turn', { player: m[1] })],
  [/^(.+?) can no longer use VSTAR Powers$/, (m) => ev('vstar_used', { player: m[1] })],
  [/^(.+?) was activated$/, (m) => ev('activated', { what: m[1] })],
  [/^All Prize cards taken\. (.+?) wins$/, (m) => ev('game_end', { winner: m[1], reason: 'prizes' })],
  [/^(.+?) conceded\. (.+?) wins$/, (m) => ev('game_end', { winner: m[2], reason: 'concede' })],
  [new RegExp("^Knocked Out with no Benched Pok[ée]mon\\. (.+?) wins$"), (m) => ev('game_end', { winner: m[1], reason: 'no_bench' })],
  [/^Opponent was inactive for too long\. (.+?) wins$/, (m) => ev('game_end', { winner: m[1], reason: 'timeout' })],
  [/^Opponent took all of their Prize cards\. (.+?) wins$/, (m) => ev('game_end', { winner: m[1], reason: 'prizes' })],
  [new RegExp("^Knocked Out all your opponent's Pok[ée]mon in play and took all your Prize cards\\. (.+?) wins$"), (m) => ev('game_end', { winner: m[1], reason: 'prizes' })],
  [new RegExp("^No Benched Pok[ée]mon for backup\\. (.+?) wins$"), (m) => ev('game_end', { winner: m[1], reason: 'no_bench' })],
  [/^(?:Your|Opponent's) deck ran out of cards\. (.+?) wins$/, (m) => ev('game_end', { winner: m[1], reason: 'deck_out' })],
];

// Italian rules (period already stripped by classify). Source: harvested IT grammar.
const RULES_IT = [
  // coin / order
  [/^(.+?) ha scelto (testa|croce) per il lancio della moneta iniziale$/, (m) => ev('coin_choose', { player: m[1], side: m[2] })],
  [/^(.+?) ha vinto il lancio della moneta$/, (m) => ev('coin_win', { player: m[1] })],
  [/^(.+?) ha deciso di andare per (primo|secondo)$/, (m) => ev('go_order', { player: m[1], order: m[2] === 'primo' ? 'first' : 'second' })],
  [/^(.+?) ha lanciato una moneta con risultato (testa|croce)$/, (m) => ev('coin_flip', { player: m[1], result: m[2] })],
  // mulligan ("mano perdente"; logged cumulatively: 1, then "2 mani perdenti", ...)
  [/^(.+?) ha dichiarato una mano perdente$/, (m) => ev('mulligan', { player: m[1], count: 1 })],
  [/^(.+?) ha dichiarato (\d+) mani perdenti$/, (m) => ev('mulligan', { player: m[1], count: Number(m[2]) })],
  [/^Carte mostrate per la mano perdente: (\d+)$/, (m, s) => ev('mulligan_reveal', { n: Number(m[1]), known: s.cards.length > 0 })],
  // draws (specific -> generic)
  [/^(.+?) ha pescato (\d+) carte come mano d'apertura$/, (m, s) => ev('draw_opening', { player: m[1], count: Number(m[2]), known: s.cards.length > 0 })],
  [/^(\d+) carte pescate$/, (m) => ev('draw_detail', { count: Number(m[1]) })],
  [/^(.+?) ha pescato una carta$/, (m) => ev('draw', { player: m[1], count: 1, known: false })],
  [/^(.+?) ha pescato (\d+) carte e le ha giocate in panchina$/, (m, s) => ev('draw_to_bench', { player: m[1], count: Number(m[2]), known: s.cards.length > 0 })],
  [/^(.+?) ha pescato e giocato (.+?) in panchina$/, (m) => ev('draw_to_bench', { player: m[1], count: 1, known: true, card: m[2] })],
  [/^(.+?) ha pescato (\d+) carte$/, (m, s) => ev('draw', { player: m[1], count: Number(m[2]), known: s.cards.length > 0 })],
  [/^(.+?) ha pescato (.+?)$/, (m) => ev('draw', { player: m[1], count: 1, known: true, card: m[2] })],
  // plays / attach / evolve / retreat
  [/^(.+?) ha giocato (.+?) in posizione attiva$/, (m) => ev('play', { player: m[1], card: m[2], to: 'Active Spot' })],
  [/^(.+?) ha giocato (.+?) in panchina$/, (m) => ev('play', { player: m[1], card: m[2], to: 'Bench' })],
  [/^(.+?) ha giocato (.+?) nello spazio delle carte Stadio$/, (m) => ev('play', { player: m[1], card: m[2], to: 'Stadium spot' })],
  [/^(.+?) ha giocato (.+?)$/, (m) => ev('play_trainer', { player: m[1], card: m[2] })],
  [/^(.+?) ha assegnato (.+?) a (.+?) (in posizione attiva|in panchina)$/, (m) => ev('attach', { player: m[1], card: m[2], target: m[3], where: m[4] })],
  [/^(.+?) ha fatto evolvere (.+?) (?:in panchina|in posizione attiva) in (.+?)$/, (m) => ev('evolve', { player: m[1], from: m[2], to: m[3] })],
  [/^(.+?) ha fatto involvere (.+?) (?:in panchina|in posizione attiva) in (.+?)$/, (m) => ev('devolve', { player: m[1], from: m[2], to: m[3] })],
  [/^(.+?) ha ritirato (.+?) in panchina$/, (m) => ev('retreat', { player: m[1], pokemon: m[2] })],
  // attacks / abilities ("<pokemon> di <player> ...")
  [/^(.+?) di (.+?) ha usato (.+?) su (.+?) di (.+?), infliggendo (\d+) danni/, (m) => ev('attack', { player: m[2], pokemon: m[1], move: m[3], target: m[4], damage: Number(m[6]) })],
  [/^(.+?) di (.+?) ha usato (.+?) su (.+?), infliggendo (\d+) danni$/, (m) => ev('attack', { player: m[2], pokemon: m[1], move: m[3], target: m[4], damage: Number(m[5]) })],
  [/^(.+?) di (.+?) ha subito (\d+) danni in più a causa della debolezza al tipo (\w+)/, (m) => ev('weakness_bonus', { player: m[2], pokemon: m[1], damage: Number(m[3]), weakness: m[4] })],
  [/^(.+?) di (.+?) ha usato (.+?)$/, (m) => ev('ability', { player: m[2], pokemon: m[1], move: m[3] })],
  [/^(.+?) di (.+?) ha subito (\d+) danni$/, (m) => ev('damage_taken', { player: m[2], pokemon: m[1], damage: Number(m[3]) })],
  // state
  [/^Analisi dei danni:$/, () => ev('damage_breakdown', {})],
  [new RegExp("^(.+?)(?: di (.+?))? è ora in posizione attiva$"), (m) => ev('now_active', { pokemon: m[1], player: m[2] })],
  [new RegExp("^(.+?) di (.+?) è stato scambiato con (.+?) di (.+?) ed è ora il Pok[ée]mon attivo$"), (m) => ev('switch', { player: m[2], from: m[1], to: m[3] })],
  [/^(.+?) di (.+?) è stato messo KO!$/, (m) => ev('ko', { player: m[2], pokemon: m[1] })],
  [new RegExp("^(.+?)(?: di (.+?))? è ora (" + COND_IT + ")$"), (m) => ev('condition_applied', { pokemon: m[1], player: m[2], condition: m[3] })],
  [new RegExp("^(.+?) di (.+?) non è più (" + COND_IT + ")$"), (m) => ev('condition_removed', { pokemon: m[1], player: m[2], condition: m[3] })],
  [new RegExp("^(\\d+) segnalini danno sono stati messi su (.+?) di (.+?) per la condizione speciale di (" + COND_IT + ")$"), (m) => ev('condition_damage', { n: Number(m[1]), target: m[2], player: m[3], condition: m[4] })],
  [new RegExp("^Un segnalino danno è stato messo su (.+?) di (.+?) per la condizione speciale di (" + COND_IT + ")$"), (m) => ev('condition_damage', { n: 1, target: m[1], player: m[2], condition: m[3] })],
  [new RegExp("^Controllo Pok[ée]mon$"), () => ev('checkup', {})],
  [/^(.+?) ha messo (\d+|un) segnalin[oi] danno su (.+?) di (.+?)$/, (m) => ev('damage_counters', { player: m[1], n: m[2] === 'un' ? 1 : Number(m[2]), target: m[3] })],
  [/^(.+?) ha spostato (\d+|un) segnalin[oi] danno da (.+?) di (.+?) a (.+?) di (.+?)$/, (m) => ev('move_damage_counters', { player: m[1], n: m[2] === 'un' ? 1 : Number(m[2]), from: m[3], to: m[5] })],
  [/^(.+?) di (.+?) ha curato (\d+) danni$/, (m) => ev('heal', { player: m[2], pokemon: m[1], amount: Number(m[3]) })],
  // prizes / hand
  [/^(.+?) ha preso (?:una carta Premio|(\d+) carte Premio)$/, (m) => ev('prize', { player: m[1], count: m[2] ? Number(m[2]) : 1 })],
  [/^Una carta si aggiunge alla mano di (.+?)$/, (m) => ev('to_hand', { player: m[1], known: false })],
  [/^(.+?) si aggiunge alla mano di (.+?)$/, (m) => ev('to_hand', { player: m[2], known: true, card: m[1] })],
  // discards / shuffles / deck ops
  [/^(\d+) cart[ae] (?:è stata scartata|sono state scartate) da (.+?)$/, (m, s) => ev('discard_from', { count: Number(m[1]), target: m[2], known: s.cards.length > 0 })],
  [/^(.+?) di (.+?) ha fatto scartare (.+?)$/, (m) => ev('discard', { player: m[2], pokemon: m[1], card: m[3], count: 1 })],
  [/^(.+?) ha scartato (\d+) carte$/, (m, s) => ev('discard', { player: m[1], count: Number(m[2]), known: s.cards.length > 0 })],
  [/^(.+?) ha scartato (.+?)$/, (m) => ev('discard', { player: m[1], card: m[2], count: 1 })],
  [/^(.+?) ha rimischiato il proprio mazzo$/, (m) => ev('shuffle_deck', { player: m[1] })],
  [/^(.+?) ha rimischiato la propria mano$/, (m) => ev('shuffle_hand', { player: m[1] })],
  [/^(.+?) ha rimischiato (\d+) carte nel suo mazzo$/, (m) => ev('shuffle_into_deck', { player: m[1], count: Number(m[2]) })],
  [/^(.+?) ha messo (\d+) carte in fondo al suo mazzo$/, (m) => ev('to_bottom', { player: m[1], count: Number(m[2]) })],
  [/^(.+?) ha messo (?!\d+ carte)(.+?) in fondo al suo mazzo$/, (m) => ev('to_bottom', { player: m[1], card: m[2], count: 1 })],
  [/^(.+?) ha spostato (\d+) carte di (.+?) nel suo mazzo$/, (m) => ev('to_deck', { player: m[1], count: Number(m[2]) })],
  [/^(.+?) ha spostato (\d+) carte di (.+?) nella sua mano$/, (m) => ev('moved_to_hand', { player: m[1], count: Number(m[2]) })],
  [/^(.+?) ha spostato (.+?) di (.+?) nella sua mano$/, (m) => ev('moved_to_hand', { player: m[1], card: m[2] })],
  // misc / game end
  [/^La carta (.+?) è stata attivata$/, (m) => ev('activated', { what: m[1] })],
  [/^(.+?) ha terminato il proprio turno$/, (m) => ev('end_turn', { player: m[1] })],
  [/^(.+?) non ha effettuato un'azione in tempo$/, (m) => ev('inactive', { player: m[1] })],
  [/^Hai concesso la vittoria all'avversario\. (.+?) ha vinto$/, (m) => ev('game_end', { winner: m[1], reason: 'concede' })],
  [/^Tutte le carte Premio sono state prese\. (.+?) ha vinto$/, (m) => ev('game_end', { winner: m[1], reason: 'prizes' })],
  [/(?:^|\. )([^.]+?) ha vinto$/, (m) => ev('game_end', { winner: m[1], reason: 'win' })],
];

function detectLang(raw) {
  if (/(^|\n)Allestimento(\n|$)/.test(raw) || /\bha pescato\b/.test(raw) || /(^|\n)Turno di /.test(raw)) return 'it';
  return 'en';
}

function classify(stmt, rules) {
  const text = stmt.text.replace(/\s*\.\s*$/, '');
  for (const [re, build] of rules) {
    const m = text.match(re);
    if (m) { const e = build(m, stmt); e.line = stmt.line; if (stmt.cards.length) e.cards = stmt.cards; return e; }
  }
  return null;
}

export function parseLog(rawIn) {
  const raw = normalizeRaw(rawIn);
  const lines = raw.split(/\r?\n/);
  const lang = detectLang(raw);
  const isIT = lang === 'it';
  const rules = isIT ? RULES_IT : RULES_EN;
  const setupWord = isIT ? 'Allestimento' : 'Setup';
  const reTurnEN1 = /^Turn # (\d+) - (.+?)'s Turn$/;
  const reTurnEN2 = /^(.+?)'s Turn$/;
  const reTurnIT = /^(?:Turn #\s*\d+\s*-\s*)?Turno di (.+)$/;

  const turns = [];
  let current = { n: 0, player: 'Setup', statements: [] };
  turns.push(current);
  let lastStmt = null, blankCount = 0, bulletLists = 0, turnSeq = 0;

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t === '') { blankCount++; continue; }
    if (t === setupWord) continue;
    if (isIT) {
      const mh = t.match(reTurnIT);
      if (mh) { current = { n: ++turnSeq, player: mh[1], statements: [] }; turns.push(current); lastStmt = null; continue; }
    } else {
      const mh = t.match(reTurnEN1);
      if (mh) { turnSeq = Number(mh[1]); current = { n: turnSeq, player: mh[2], statements: [] }; turns.push(current); lastStmt = null; continue; }
      const mh2 = t.match(reTurnEN2);
      if (mh2) { current = { n: ++turnSeq, player: mh2[1], statements: [] }; turns.push(current); lastStmt = null; continue; }
    }
    if (t.startsWith('•')) {
      const cards = t.replace(/^•\s*/, '').split(',').map((s) => s.trim()).filter(Boolean);
      if (lastStmt) lastStmt.cards.push(...cards);
      bulletLists++;
      continue;
    }
    const isSub = t.startsWith('-');
    const text = isSub ? t.replace(/^-\s*/, '') : t;
    const stmt = { line: i + 1, level: isSub ? 'sub' : 'main', text, cards: [] };
    current.statements.push(stmt);
    lastStmt = stmt;
  }

  const unrecognized = [];
  const typeHist = {};
  const players = new Set();
  for (const tr of turns) if (tr.n > 0) players.add(tr.player);

  const parsedTurns = [];
  for (const tr of turns) {
    const events = [];
    for (const s of tr.statements) {
      const e = classify(s, rules);
      if (!e) { unrecognized.push({ line: s.line, text: s.text }); continue; }
      typeHist[e.type] = (typeHist[e.type] || 0) + 1;
      if (e.player) players.add(e.player);
      events.push(e);
    }
    parsedTurns.push({ n: tr.n, player: tr.player, events });
  }

  const drawStats = {};
  for (const p of players) drawStats[p] = { draws: 0, eventsKnown: 0, eventsUnknown: 0, cardsKnown: 0, cardsHidden: 0 };
  for (const tr of parsedTurns) for (const e of tr.events) {
    if (e.type === 'draw' || e.type === 'draw_opening' || e.type === 'draw_to_bench') {
      const d = drawStats[e.player]; if (!d) continue;
      d.draws += 1;
      if (e.known) { d.eventsKnown += 1; d.cardsKnown += e.count || 1; }
      else { d.eventsUnknown += 1; d.cardsHidden += e.count || 1; }
    }
  }
  let owner = null, bestUnknown = Infinity, bestKnown = -1;
  for (const p of Object.keys(drawStats)) {
    const d = drawStats[p];
    if (d.draws === 0) continue;
    if (d.eventsUnknown < bestUnknown || (d.eventsUnknown === bestUnknown && d.eventsKnown > bestKnown)) {
      bestUnknown = d.eventsUnknown; bestKnown = d.eventsKnown; owner = p;
    }
  }
  const opponent = [...players].find((p) => p !== owner) || null;
  const firstPlayer = (() => { for (const tr of parsedTurns) for (const e of tr.events) if (e.type === 'go_order' && e.order === 'first') return e.player; return null; })();
  const end = (() => { for (const tr of parsedTurns) for (const e of tr.events) if (e.type === 'game_end') return e; return null; })();

  const totalStmts = turns.reduce((a, t) => a + t.statements.length, 0);
  const recognized = totalStmts - unrecognized.length;

  return {
    match: {
      language: lang,
      players: [...players], perspectiveOwner: owner, opponent, firstPlayer,
      winner: end ? end.winner : null, endReason: end ? end.reason : null,
      turnCount: parsedTurns.filter((t) => t.n > 0).length,
    },
    summary: {
      totalLines: lines.length, blankLines: blankCount, bulletCardLists: bulletLists,
      statements: totalStmts, recognized, unrecognized: unrecognized.length,
      recognitionRate: totalStmts ? +(recognized / totalStmts * 100).toFixed(1) : 0,
      eventTypes: typeHist, drawVisibility: drawStats,
    },
    turns: parsedTurns,
    unrecognized,
  };
}

const LOCATION_WORDS = new Set(['Active Spot', 'Bench', 'Stadium spot']);
export function extractCardNames(parsed) {
  const names = new Set();
  const fields = ['card', 'from', 'to'];
  if (parsed && Array.isArray(parsed.turns)) {
    for (const tr of parsed.turns) {
      if (!tr || !Array.isArray(tr.events)) continue;
      for (const e of tr.events) {
        if (!e) continue;
        // 'to' is the destination zone on play events (a location, not a card) but the
        // evolved-into Pokémon on evolve events — skip the known location words.
        for (const f of fields) { const v = e[f]; if (typeof v === 'string' && v && !LOCATION_WORDS.has(v)) names.add(v); }
      }
    }
  }
  return [...names].sort();
}
