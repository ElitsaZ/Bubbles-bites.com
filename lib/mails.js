// The texts of all customer emails, Dutch and English.
const { esc } = require('./email.js');

const money = (n, L) => new Intl.NumberFormat(L === 'en' ? 'en-IE' : 'nl-NL', { style: 'currency', currency: 'EUR' }).format(n);
const day = (iso, L) => new Intl.DateTimeFormat(L === 'en' ? 'en-GB' : 'nl-NL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z'));
const PLAN = { nl: { single: 'Single Box', three: '3-Maanden pakket', yearly: 'Jaarpakket' }, en: { single: 'Single Box', three: '3-Months package', yearly: 'Yearly package' } };
const AF = { nl: { none: 'Met bubbels', replace: 'Alcoholvrije fles in plaats van de bubbels', extra: 'Met een extra alcoholvrije fles' }, en: { none: 'With the bubbly', replace: 'Alcohol-free bottle instead of the bubbly', extra: 'With an extra alcohol-free bottle' } };
const BITES = { nl: ['Hapjes voor twee', 'Hapjes voor vier'], en: ['Bites for two', 'Bites for four'] };
const choices = (o, L) => AF[L][o.alcoholFree] + ' · ' + BITES[L][o.extraBites ? 1 : 0];

function layout(L, title, blocks) {
  const html = blocks.map(b => {
    if (typeof b === 'string') return '<p style="margin:0 0 18px">' + esc(b) + '</p>';
    if (b.rows) return '<table role="presentation" width="100%" style="border-collapse:collapse;margin:8px 0 24px">' + b.rows.map(([k, v]) => '<tr><td style="padding:10px 0;border-bottom:1px solid #EDE4D3;color:#6b6478">' + esc(k) + '</td><td align="right" style="padding:10px 0;border-bottom:1px solid #EDE4D3">' + esc(v) + '</td></tr>').join('') + '</table>';
    if (b.button) return '<p style="margin:28px 0"><a href="' + esc(b.url) + '" style="display:inline-block;background:#2B2438;color:#FAF6EE;text-decoration:none;font-family:Montserrat,Arial,sans-serif;font-size:12px;font-weight:600;letter-spacing:2px;text-transform:uppercase;padding:16px 26px">' + esc(b.button) + '</a></p>';
    if (b.link) return '<p style="margin:0 0 18px;font-size:14px"><a href="' + esc(b.url) + '" style="color:#2B2438">' + esc(b.link) + '</a></p>';
    return '';
  }).join('');
  const text = [title, ...blocks.map(b => typeof b === 'string' ? b : b.rows ? b.rows.map(r => r.join(': ')).join('\n') : b.url ? (b.button || b.link) + ': ' + b.url : '')].join('\n\n') + '\n\nBubbles & Bites\ninfo@bubbles-bites.com';
  return {
    text,
    html: '<!doctype html><html lang="' + L + '"><body style="margin:0;background:#EDE4D3"><table role="presentation" width="100%"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" style="max-width:560px;background:#FAF6EE;border-collapse:collapse">' +
      '<tr><td style="background:#2B2438;color:#FAF6EE;padding:28px 32px;font-family:\'Cormorant Garamond\',Georgia,serif;font-size:26px">Bubbles &amp; Bites<div style="font-family:Montserrat,Arial,sans-serif;font-size:10px;letter-spacing:3px;color:#B08D57;margin-top:8px">THE ART OF THE PAUSE</div></td></tr>' +
      '<tr><td style="padding:36px 32px;font-family:Lora,Georgia,serif;font-size:16px;line-height:1.65;color:#2B2438"><h1 style="margin:0 0 20px;font-family:\'Cormorant Garamond\',Georgia,serif;font-weight:400;font-size:34px;line-height:1.15">' + esc(title) + '</h1>' + html + '</td></tr>' +
      '<tr><td style="padding:20px 32px;border-top:1px solid #EDE4D3;font-family:Montserrat,Arial,sans-serif;font-size:11px;line-height:1.7;color:#6b6478">Bubbles and Bites BV · KvK 42083072 · BTW NL869629190B01<br>info@bubbles-bites.com · 06 4458 7322<br>' + (L === 'nl' ? 'Geen 18, geen alcohol' : 'No 18, no alcohol') + '</td></tr></table></td></tr></table></body></html>'
  };
}
const mail = (L, subject, title, blocks) => ({ subject, ...layout(L, title, blocks) });

// 1. Order confirmation, right after the first payment.
function confirmation(L, o) {
  const nl = L === 'nl', pack = o.plan !== 'single';
  return mail(L, (nl ? 'Je bestelling is rond · ' : 'Your order is confirmed · ') + o.order, (nl ? 'Dank je wel, ' : 'Thank you, ') + o.name + '.', [
    nl ? 'We hebben je bestelling en betaling ontvangen. Je hoeft nu alleen nog een avond vrij te houden.' : 'We received your order and payment. All that is left for you is to keep the evening free.',
    { rows: [
      [nl ? 'Bestelnummer' : 'Order number', o.order],
      [nl ? 'Je keuze' : 'Your choice', PLAN[L][o.plan]],
      [nl ? 'Samenstelling' : 'In your box', choices(o, L)],
      [nl ? (pack ? 'Eerste bezorging' : 'Bezorging') : (pack ? 'First delivery' : 'Delivery'), day(o.firstDelivery, L)],
      [nl ? 'Betaald, incl. btw en bezorging' : 'Paid, incl. VAT and delivery', money(o.amount, L)]
    ] },
    ...(pack ? [nl
      ? 'Je volgende boxen komen elke maand op dezelfde weekdag. Twee weken van tevoren mailen we je: je kunt dan je keuze aanpassen of pauzeren. Daarna schrijven we het bedrag automatisch af, op de vrijdag een week voor de bezorging. Zonder wijzigingen is dat ' + money(o.nextBox, L) + ' per box.'
      : 'Your next boxes arrive every month on the same weekday. Two weeks ahead we email you, so you can change your choice or pause. We then collect the payment automatically on the Friday one week before delivery. Without changes, that is ' + money(o.nextBox, L) + ' per box.'] : []),
    nl ? 'We bezorgen zelf, tussen 9.00 en 17.00. Zorg dat er iemand van 18 jaar of ouder thuis is met een geldig ID.' : 'We deliver ourselves, between 9.00 and 17.00. Please make sure someone aged 18 or older is home with a valid ID.',
    nl ? 'Je hebt 14 dagen bedenktijd vanaf de dag dat je je (eerste) box ontvangt. De hapjes zijn bederfelijk en kunnen na bezorging niet retour; de ongeopende fles wel.' : 'You have 14 days to withdraw, counted from the day you receive your (first) box. The bites are perishable and cannot be returned after delivery; the unopened bottle can.',
    { link: nl ? 'Overeenkomst herroepen' : 'Withdraw from contract', url: o.site + '/withdraw?order=' + encodeURIComponent(o.order) },
    { link: nl ? 'Algemene voorwaarden' : 'Terms and conditions', url: o.site + (nl ? '/algemene-voorwaarden' : '/terms') }
  ]);
}

// 2. Check-in, two weeks before a next box. This is also the announcement of the payment.
function checkin(L, o) {
  const nl = L === 'nl';
  return mail(L, nl ? 'Je volgende box komt eraan' : 'Your next box is on its way', nl ? 'Alles naar wens?' : 'All as you like it?', [
    (nl ? 'Hoi ' : 'Hi ') + o.name + (nl ? ', op ' + day(o.delivery, L) + ' brengen we je volgende box.' : ', on ' + day(o.delivery, L) + ' we bring your next box.'),
    { rows: [
      [nl ? 'Samenstelling' : 'In your box', choices(o, L)],
      [nl ? 'Bedrag' : 'Amount', o.amount > 0 ? money(o.amount, L) : (nl ? 'Gratis, deze is van ons' : 'Free, this one is on us')],
      ...(o.amount > 0 ? [[nl ? 'Automatische afschrijving' : 'Automatic payment', day(o.charge, L)]] : [])
    ] },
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
      [nl ? 'Samenstelling' : 'In your box', choices(o, L)],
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
    nl ? 'Hiermee bevestigen we dat je je aankoop wilt herroepen.' : 'This confirms that you want to withdraw from your purchase.',
    { rows: [[nl ? 'Naam' : 'Name', o.name], [nl ? 'Bestelnummer' : 'Order number', o.order], [nl ? 'Wat' : 'What', o.what], [nl ? 'Ontvangen op' : 'Received on', o.when]] },
    nl ? 'We nemen binnen 2 werkdagen contact met je op over de afhandeling en een eventuele terugbetaling.' : 'We will contact you within 2 working days about the next steps and any refund.'
  ]);
}
module.exports = { confirmation, checkin, changed, payLink, moved, ending, withdrawal, money, day };
