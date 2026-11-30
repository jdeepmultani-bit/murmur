// Deterministic US -> UK spelling. Curated: only words whose UK form is unambiguous.
const PAIRS = `center:centre centers:centres centered:centred centering:centring theater:theatre theaters:theatres
fiber:fibre fibers:fibres liter:litre liters:litres caliber:calibre saber:sabre somber:sombre specter:spectre meager:meagre luster:lustre
maneuver:manoeuvre maneuvers:manoeuvres maneuvered:manoeuvred maneuvering:manoeuvring
traveled:travelled traveling:travelling traveler:traveller travelers:travellers canceled:cancelled canceling:cancelling
labeled:labelled labeling:labelling modeled:modelled modeling:modelling fueled:fuelled fueling:fuelling leveled:levelled leveling:levelling
signaled:signalled signaling:signalling totaled:totalled counseled:counselled counseling:counselling counselor:counsellor counselors:counsellors
jeweler:jeweller jewelers:jewellers marveled:marvelled marveling:marvelling quarreled:quarrelled tunneled:tunnelled dueled:duelled
rivaled:rivalled equaled:equalled channeled:channelled dialed:dialled dialing:dialling funneled:funnelled shoveled:shovelled unraveled:unravelled
defense:defence defenses:defences offense:offence offenses:offences gray:grey grays:greys mom:mum moms:mums
catalog:catalogue catalogs:catalogues analog:analogue airplane:aeroplane airplanes:aeroplanes aluminum:aluminium jewelry:jewellery
pajamas:pyjamas plow:plough plows:ploughs skeptic:sceptic skeptical:sceptical skepticism:scepticism mold:mould moldy:mouldy
mustache:moustache cozy:cosy aging:ageing artifact:artefact artifacts:artefacts enroll:enrol enrollment:enrolment fulfill:fulfil
fulfillment:fulfilment installment:instalment installments:instalments skillful:skilful willful:wilful donut:doughnut donuts:doughnuts
math:maths toward:towards esthetic:aesthetic pediatric:paediatric anemia:anaemia estrogen:oestrogen orthopedic:orthopaedic
licorice:liquorice`
const MAP: Record<string, string> = Object.fromEntries(PAIRS.split(/\s+/).filter(Boolean).map((p) => p.split(':')))

const OUR_STEMS = 'col|fav|hon|hum|lab|neighb|behavi|flav|harb|rum|vap|arm|endeav|od|rig|val|vig|savi|cand|clam|parl|splend|tum'
const OUR_SUFFIX = 'ed|ing|ful|fully|less|able|ably|ite|ites|al|ally|hood|hoods|er|ers|s|'
const OUR_RE = new RegExp(`\\b(${OUR_STEMS})or(${OUR_SUFFIX})\\b`, 'gi')
const MAP_RE = new RegExp(`\\b(${Object.keys(MAP).sort((a, b) => b.length - a.length).join('|')})\\b`, 'gi')
const IZE_RE = /\b([a-z]+?)(i|y)z(e|es|ed|ing|er|ers|ation|ations|ational|able)\b/gi
const IZE_KEEP = /(size[sd]?|sizing|sizers?|sizable|seiz\w*|priz(e|es|ed|ing)|maize|baize|belize|assizes?)$/i

export function matchCase(orig: string, repl: string): string {
  if (orig.length > 1 && orig === orig.toUpperCase()) return repl.toUpperCase()
  if (orig[0] === orig[0].toUpperCase()) return repl[0].toUpperCase() + repl.slice(1)
  return repl
}

export function toBritish(text: string): string {
  return text
    .replace(MAP_RE, (m) => matchCase(m, MAP[m.toLowerCase()]))
    .replace(OUR_RE, (m, stem: string, suf: string) => matchCase(m, `${stem}our${suf}`.toLowerCase()))
    .replace(IZE_RE, (m, stem: string, iy: string, suf: string) => (IZE_KEEP.test(m) ? m : matchCase(m, `${stem}${iy}s${suf}`.toLowerCase())))
}
