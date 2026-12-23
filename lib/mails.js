// The texts of all customer emails, Dutch and English.
const { esc } = require('./email.js');
const CONFIG = require('./config.js');

// The emails bring their own fonts under their own names, so fonts installed on someone's computer cannot change the look.
const font = (name, file, pkg, weight) => "@font-face{font-family:'" + name + "';font-style:normal;font-weight:" + weight + ";src:url('https://www.bubbles-bites.com/assets/fonts/" + file + "') format('woff2'),url('https://cdn.jsdelivr.net/npm/@fontsource/" + pkg + "/files/" + file + "') format('woff2')}";
const FONTS = font('BnB Title', 'cormorant-garamond-latin-500-normal.woff2', 'cormorant-garamond@5', 500) + font('BnB Text', 'lora-latin-400-normal.woff2', 'lora@5', 400) + font('BnB Label', 'montserrat-latin-500-normal.woff2', 'montserrat@5', 500);
const TITLE = "font-family:'BnB Title',Georgia,serif;font-style:normal;font-weight:500", TEXT = "font-family:'BnB Text',Georgia,serif;font-style:normal;font-weight:400", LABEL = "font-family:'BnB Label',Helvetica,Arial,sans-serif;font-style:normal;font-weight:500";

const money = (n, L) => new Intl.NumberFormat(L === 'en' ? 'en-IE' : 'nl-NL', { style: 'currency', currency: 'EUR' }).format(n);
const day = (iso, L) => new Intl.DateTimeFormat(L === 'en' ? 'en-GB' : 'nl-NL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z'));
const PLAN = { nl: { single: 'Single Box', three: '3-Maanden pakket', yearly: 'Jaarpakket' }, en: { single: 'Single Box', three: '3-Months package', yearly: 'Yearly package' } };
const AF = { nl: { none: 'Bubbels', replace: 'Alcoholvrij', extra: 'Bubbels + alcoholvrije fles' }, en: { none: 'Bubbly', replace: 'Alcohol-free', extra: 'Bubbly + alcohol-free bottle' } };
const BITES = { nl: ['Voor twee', 'Voor vier'], en: ['For two', 'For four'] };
const slot = (o, L) => (CONFIG.slots[o.slot] ? [[L === 'nl' ? 'Tijd' : 'Time', CONFIG.slots[o.slot][L]]] : []);
const choices = (o, L) => [[L === 'nl' ? 'Fles' : 'Bottle', AF[L][o.alcoholFree]], [L === 'nl' ? 'Hapjes' : 'Bites', BITES[L][o.extraBites ? 1 : 0]]];

function layout(L, title, blocks) {
  const html = blocks.map(b => {
    if (typeof b === 'string') return '<p style="margin:0 0 16px">' + esc(b) + '</p>';
    if (b.rows) return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:4px 0 26px;border-top:1px solid #EDE4D3">' + b.rows.map(([k, v]) => '<tr><td valign="top" style="' + TEXT + ';font-size:15px;line-height:22px;padding:11px 16px 11px 0;border-bottom:1px solid #EDE4D3;color:#6b6478">' + esc(k) + '</td><td valign="top" align="right" style="' + TEXT + ';font-size:15px;line-height:22px;padding:11px 0;border-bottom:1px solid #EDE4D3;color:#2B2438">' + esc(v) + '</td></tr>').join('') + '</table>';
    if (b.button) return '<p style="margin:26px 0"><a href="' + esc(b.url) + '" style="display:inline-block;background:#2B2438;color:#FAF6EE;text-decoration:none;' + LABEL + ';font-size:12px;letter-spacing:2px;text-transform:uppercase;padding:16px 26px">' + esc(b.button) + '</a></p>';
    if (b.links) return '<p style="margin:24px 0 0;' + LABEL + ';font-size:12px;line-height:24px">' + b.links.map(l => '<a href="' + esc(l[1]) + '" style="color:#2B2438">' + esc(l[0]) + '</a>').join(' &nbsp;·&nbsp; ') + '</p>';
    return '';
  }).join('');
  const text = [title, ...blocks.map(b => typeof b === 'string' ? b : b.rows ? b.rows.map(r => r.join(': ')).join('\n') : b.links ? b.links.map(l => l.join(': ')).join('\n') : b.button + ': ' + b.url)].join('\n\n') + '\n\nBubbles & Bites\ninfo@bubbles-bites.com';
  return {
    text,
    html: '<!doctype html><html lang="' + L + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>' + FONTS + '</style></head><body style="margin:0;background:#EDE4D3"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FAF6EE;border-collapse:collapse">' +
      '<tr><td style="background:#2B2438;color:#FAF6EE;padding:28px 32px 26px;' + TITLE + ';font-size:28px;line-height:32px">Bubbles &amp; Bites<div style="' + LABEL + ';font-size:10px;line-height:16px;letter-spacing:3px;color:#B08D57;margin-top:6px">THE ART OF THE PAUSE</div></td></tr>' +
      '<tr><td style="padding:36px 32px 38px;' + TEXT + ';font-size:16px;line-height:26px;color:#2B2438"><h1 style="margin:0 0 18px;' + TITLE + ';font-size:36px;line-height:40px">' + esc(title) + '</h1>' + html + '</td></tr>' +
      '<tr><td style="padding:20px 32px;border-top:1px solid #EDE4D3;' + LABEL + ';font-size:11px;line-height:19px;color:#6b6478">Bubbles and Bites BV · KvK 42083072 · ' + (L === 'nl' ? 'btw' : 'VAT') + ' NL869629190B01<br>info@bubbles-bites.com · 06 4458 7322<br>' + (L === 'nl' ? 'Geen 18, geen alcohol' : 'No 18, no alcohol') + '</td></tr></table></td></tr></table></body></html>'
  };
}
const mail = (L, subject, title, blocks) => ({ subject, ...layout(L, title, blocks) });

// 1. Order confirmation, right after the first payment.
function confirmation(L, o) {
  const nl = L === 'nl', pack = o.plan !== 'single', until = CONFIG.withdrawUntil(o.firstDelivery);
  return mail(L, (nl ? 'Je bestelling is rond · ' : 'Your order is confirmed · ') + o.order, (nl ? 'Dank je wel, ' : 'Thank you, ') + o.name + '.', [
    nl ? 'We hebben je bestelling en betaling ontvangen. Je hoeft nu alleen nog een avond vrij te houden.' : 'We received your order and payment. All that is left for you is to keep the evening free.',
    { rows: [
      [nl ? 'Bestelnummer' : 'Order number', o.order],
      [nl ? 'Je keuze' : 'Your choice', PLAN[L][o.plan]],
      ...choices(o, L),
      [nl ? (pack ? 'Eerste bezorging' : 'Bezorging') : (pack ? 'First delivery' : 'Delivery'), day(o.firstDelivery, L)],
      ...slot(o, L),
      ...(o.discount ? [[nl ? 'Prijs' : 'Price', money(o.amount + o.discount, L)], [nl ? 'Vriendenkorting' : 'Friends discount', '− ' + money(o.discount, L)]] : []),
      [nl ? 'Betaald' : 'Paid', money(o.amount, L)]
    ] },
    ...(pack ? [nl
      ? 'Je volgende boxen komen elke maand op dezelfde weekdag. Twee weken van tevoren mailen we je: je kunt dan je keuze aanpassen of pauzeren. Daarna schrijven we het bedrag automatisch af, op de vrijdag een week voor de bezorging. Zonder wijzigingen is dat ' + money(o.nextBox, L) + ' per box.'
      : 'Your next boxes arrive every month on the same weekday. Two weeks ahead we email you, so you can change your choice or pause. We then collect the payment automatically on the Friday one week before delivery. Without changes, that is ' + money(o.nextBox, L) + ' per box.'] : []),
    nl ? 'Je prijs is inclusief btw en bezorging. Zorg dat er in het gekozen tijdvak iemand van 18 jaar of ouder thuis is met een geldig ID.' : 'Your price includes VAT and delivery. Please make sure someone aged 18 or older is home during your time slot, with a valid ID.',
    ...(pack ? [nl ? 'Bewaar je lege box goed: we ruilen hem bij elke volgende bezorging om voor een volle. Is hij kwijt of beschadigd, dan rekenen we € 15. De laatste box mag je houden.' : 'Please keep your empty box safe: we swap it for a full one at every next delivery. If it is lost or damaged, we charge €15. The last box is yours to keep.'] : []),
    ...(pack ? [nl
      ? 'Wil je toch niet verder met je pakket? Je kunt het stoppen tot en met ' + day(until, L) + ', 14 dagen na je eerste box. Boxen die al bezorgd zijn, betaal je wel. Ze worden vers gemaakt en kunnen niet retour.'
      : 'Not for you after all? You can stop your package until ' + day(until, L) + ', 14 days after your first box. Boxes already delivered still need to be paid. They are freshly made and cannot be returned.'] : [nl
      ? 'Je box wordt vers voor je gemaakt. Daarom geldt er geen bedenktijd en kun je hem niet annuleren of retourneren.'
      : 'Your box is freshly made for you. That is why there is no withdrawal period, and it cannot be cancelled or returned.']),
    nl ? 'Klopt er iets niet, of wil je iets kwijt? Laat het ons binnen 24 uur na bezorging weten, het liefst met een foto. Dan zoeken we een oplossing.' : 'Is something not right, or do you have feedback? Let us know within 24 hours of delivery, with a photo if possible, and we will find a solution.',
    { links: [...(pack ? [[nl ? 'Overeenkomst herroepen' : 'Withdraw from contract', o.site + '/withdraw?order=' + encodeURIComponent(o.order)]] : []), [nl ? 'Algemene voorwaarden' : 'Terms and conditions', o.site + (nl ? '/algemene-voorwaarden' : '/terms')]] }
  ]);
}

// 2. Check-in, two weeks before a next box. This is also the announcement of the payment.
function checkin(L, o) {
  const nl = L === 'nl';
  return mail(L, nl ? 'Je volgende box komt eraan' : 'Your next box is on its way', nl ? 'Alles naar wens?' : 'All as you like it?', [
    (nl ? 'Hoi ' : 'Hi ') + o.name + (nl ? ', op ' + day(o.delivery, L) + ' brengen we je volgende box.' : ', on ' + day(o.delivery, L) + ' we bring your next box.'),
    { rows: [
      ...slot(o, L),
      ...choices(o, L),
      [nl ? 'Bedrag' : 'Amount', o.amount > 0 ? money(o.amount, L) : (nl ? 'Gratis, deze is van ons' : 'Free, this one is on us')],
      ...(o.amount > 0 ? [[nl ? 'Automatische afschrijving' : 'Automatic payment', day(o.charge, L)]] : [])
    ] },
    nl ? 'Zet je lege box alvast klaar. Die ruilen we bij de bezorging om voor een volle.' : 'Please have your empty box ready. We swap it for a full one when we deliver.',
    nl ? 'Klopt alles? Dan hoef je niets te doen. Liever alcoholvrij, hapjes voor vier of deze maand pauzeren? Dat regel je tot en met ' + day(o.deadline, L) + ', 23.59 uur.' : 'All good? Then there is nothing to do. Prefer alcohol-free, bites for four, or a pause this month? You can change it until ' + day(o.deadline, L) + ', 23:59.',
    { button: nl ? 'Bekijk of wijzig je box' : 'See or change your box', url: o.url }
  ]);
}

// 3. After the customer changed something.
function changed(L, o) {
  const nl = L === 'nl';
  if (o.pause) return mail(L, nl ? 'Je box is gepauzeerd' : 'Your box is paused', nl ? 'Deze maand even niet.' : 'Not this month.', [
    nl ? 'Je box van ' + day(o.delivery, L) + ' slaan we over. Er wordt niets afgeschreven. Je box schuift door naar het einde van je pakket.' : 'We skip your box of ' + day(o.delivery, L) + '. Nothing will be charged. The box moves to the end of your package.',
    nl ? 'Bedacht? Je kunt dit nog terugdraaien tot en met ' + day(o.deadline, L) + '.' : 'Changed your mind? You can undo this until ' + day(o.deadline, L) + '.',
    { button: nl ? 'Bekijk je box' : 'See your box', url: o.url }
  ]);
  return mail(L, nl ? 'Je box is aangepast' : 'Your box is updated', nl ? 'Helemaal goed.' : 'All set.', [
    { rows: [
      [nl ? 'Bezorging' : 'Delivery', day(o.delivery, L)],
      ...choices(o, L),
      [nl ? 'Bedrag' : 'Amount', o.amount > 0 ? money(o.amount, L) : (nl ? 'Gratis' : 'Free')],
      ...(o.amount > 0 ? [[nl ? 'Automatische afschrijving' : 'Automatic payment', day(o.charge, L)]] : [])
    ] },
    nl ? 'Deze keuze geldt ook voor je volgende boxen. Je kunt hem elke maand weer aanpassen.' : 'This choice also applies to your next boxes. You can change it again every month.'
  ]);
}

// 4. Automatic payment failed twice: pay by link.
function payLink(L, o) {
  const nl = L === 'nl';
  return mail(L, nl ? 'Je betaling is niet gelukt' : 'Your payment did not go through', nl ? 'Even je hulp nodig.' : 'We need a little help.', [
    nl ? 'Het lukte niet om ' + money(o.amount, L) + ' af te schrijven voor je box van ' + day(o.delivery, L) + '. Met de knop hieronder betaal je hem alsnog.' : 'We could not collect ' + money(o.amount, L) + ' for your box of ' + day(o.delivery, L) + '. You can still pay with the button below.',
    { button: nl ? 'Betaal je box' : 'Pay for your box', url: o.url },
    nl ? 'Betaal je voor ' + day(o.cutoff, L) + ', 23.59 uur? Dan komt je box gewoon. Lukt dat niet, dan slaan we deze maand over en betaal je niets.' : 'If you pay by ' + day(o.cutoff, L) + ', 23:59, your box will arrive as planned. If not, we skip this month and you pay nothing.'
  ]);
}

// 5. Box moved to the next month.
function moved(L, o) {
  const nl = L === 'nl';
  return mail(L, nl ? 'Je box schuift een maand door' : 'Your box moves to next month', nl ? 'Tot volgende maand.' : 'See you next month.', [
    o.reason === 'pause'
      ? (nl ? 'Zoals gevraagd slaan we je box van ' + day(o.delivery, L) + ' over.' : 'As you asked, we skip your box of ' + day(o.delivery, L) + '.')
      : (nl ? 'De betaling voor je box van ' + day(o.delivery, L) + ' is niet rondgekomen, dus we slaan deze maand over.' : 'The payment for your box of ' + day(o.delivery, L) + ' was not completed, so we skip this month.'),
    nl ? 'Er wordt niets in rekening gebracht. Je volgende box komt op ' + day(o.next, L) + '.' : 'Nothing is charged. Your next box arrives on ' + day(o.next, L) + '.'
  ]);
}

// 6. Reminder before the package ends, and 7. confirmation of a withdrawal.
function ending(L, o) {
  const nl = L === 'nl';
  return mail(L, nl ? 'Je laatste box komt eraan' : 'Your last box is coming up', nl ? 'Nog één pauze te gaan.' : 'One more pause to go.', [
    nl ? 'Op ' + day(o.delivery, L) + ' brengen we de laatste box van je pakket. Daarna stopt het vanzelf; je hoeft niets op te zeggen.' : 'On ' + day(o.delivery, L) + ' we bring the last box of your package. After that it ends by itself; there is nothing to cancel.',
    nl ? 'Wil je door? Bestel gerust een nieuw pakket of antwoord op deze mail.' : 'Would you like to continue? Order a new package or simply reply to this email.',
    { button: nl ? 'Bestel opnieuw' : 'Order again', url: o.site + '/order' }
  ]);
}
function withdrawal(L, o) {
  const nl = L === 'nl';
  return mail(L, (nl ? 'We hebben je herroeping ontvangen · ' : 'We received your withdrawal · ') + o.order, nl ? 'Je herroeping is ontvangen.' : 'Your withdrawal is received.', [
    nl ? 'Hiermee bevestigen we dat je de overeenkomst voor je pakket wilt herroepen.' : 'This confirms that you want to withdraw from the contract for your package.',
    { rows: [[nl ? 'Naam' : 'Name', o.name], [nl ? 'Bestelnummer' : 'Order number', o.order], [nl ? 'Ontvangen op' : 'Received on', o.when]] },
    nl ? 'We nemen binnen 2 werkdagen contact met je op over de afhandeling en een eventuele terugbetaling.' : 'We will contact you within 2 working days about the next steps and any refund.'
  ]);
}
// 8. Fee for a lost or damaged reusable box, 7 days before it is charged.
function boxFee(L, o) {
  const nl = L === 'nl', many = o.count > 1;
  return mail(L, nl ? 'Over je lege box' : 'About your empty box', nl ? 'Er ontbrak iets.' : 'Something was missing.', [
    nl ? 'Hoi ' + o.name + ', bij je laatste bezorging konden we ' + (many ? o.count + ' boxen niet omruilen, omdat ze ontbraken of te beschadigd waren.' : 'je lege box niet omruilen, omdat hij ontbrak of te beschadigd was.')
       : 'Hi ' + o.name + ', at your last delivery we could not swap ' + (many ? o.count + ' boxes, because they were missing or too damaged to use again.' : 'your empty box, because it was missing or too damaged to use again.'),
    nl ? 'Zoals afgesproken in onze voorwaarden rekenen we daarvoor ' + money(o.amount, L) + '. We schrijven dit automatisch af op ' + day(o.date, L) + '.'
       : 'As agreed in our terms, we charge ' + money(o.amount, L) + ' for this. We collect it automatically on ' + day(o.date, L) + '.',
    nl ? 'Heb je de box toch nog, of klopt er iets niet? Antwoord dan voor die datum op deze mail, dan lossen we het samen op.'
       : 'Did you find the box, or is something not right? Reply to this email before that date and we will sort it out together.'
  ]);
}
module.exports = { boxFee, confirmation, checkin, changed, payLink, moved, ending, withdrawal, money, day };
