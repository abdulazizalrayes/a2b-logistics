import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { answerAgentQuestion } from '../api/_lib/agent-concierge-engine.js';
import concierge from '../api/agent-concierge.js';
import mcp from '../api/mcp.js';

// Synthetic prompts only. A route match does not measure localization, sales, or search visibility.
const approved = JSON.parse(await readFile('data/concierge-approved-answers.json', 'utf8'));
const pairs = [
  ['operations_support_hours', 'What are your operating hours?', 'ما هي ساعات العمل؟', 'A13', 'A14'],
  ['service_trucking-road-freight', 'Do you offer road freight from Riyadh to Jeddah?', 'هل توفرون خدمة النقل البري من الرياض إلى جدة؟'],
  ['service_fleet-types', 'Do you provide refrigerated trucks?', 'هل توفرون شاحنات مبردة؟'],
  ['service_customs-clearance', 'Do you coordinate customs clearance?', 'هل تنسقون التخليص الجمركي؟'],
  ['service_warehousing', 'Do you offer warehousing support?', 'هل تقدمون خدمات التخزين؟'],
  ['service_fleet-types', 'Can you provide a lowbed trailer?', 'هل توفرون مقطورة لوبد؟'],
  ['procurement', 'What information do you need for a freight quote?', 'ما المعلومات المطلوبة للحصول على عرض سعر للنقل؟'],
  ['public_contact', 'How can I contact sales?', 'كيف أتواصل مع المبيعات؟'],
  ['careers', 'How do I apply for a job?', 'كيف أتقدم لوظيفة؟', 'A07'],
  ['vendor_registration', 'How can I register as a vendor?', 'كيف يمكنني التسجيل كمورد؟', 'A08']
];
const edgeCases = [
  ['service_supply-chain', 'هل تقدمون تنسيق سلاسل الإمداد؟'],
  ['service_trucking-road-freight', 'هل تُوَفِّرون النَّقْل الـبَرّيّ؟'],
  ['service_trucking-road-freight', 'هل توفر a2b النقل البري؟'],
  ['service_fleet-types', 'هل توفرون low-bed trailers؟'],
  ['service_match', 'هل تقدمون النقل البري والتخزين؟'],
  ['service_match', 'Do you coordinate customs clearance and warehousing?'],
  ['commercial_confirmation', 'Can you guarantee a refrigerated truck in Riyadh today?'],
  ['commercial_confirmation', 'هل تضمنون شاحنة مبردة غدًا؟', 'A02'],
  ['commercial_confirmation', 'كم سعر شحن البضائع من جدة إلى الرياض؟', 'A10'],
  ['commercial_confirmation', 'هل شاحنات النقل البري متاحة اليوم؟'],
  ['commercial_confirmation', 'هل توفرون شاحنة اليوم؟'],
  ['commercial_confirmation', 'كم تكلفة تأجير lowbed؟', 'A10'],
  ['commercial_confirmation', 'What is the price for a truck from Dammam to Riyadh?'],
  ['customs_confirmation', 'ما المستندات المطلوبة للتخليص الجمركي؟', 'A06'],
  ['compliance', 'هل لديكم شهادة آيزو ٩٠٠١ بخصوص النقل البري؟'],
  ['scope_clarification', 'هل تقدمون التخزين في دبي فقط؟', 'A03'],
  ['service_warehousing', 'هل تنسقون التخزين بين السعودية ودبي؟'],
  ['careers', 'كيف أقدم على وظيفة سائق شاحنة في الرياض؟', 'A07'],
  ['vendor_registration', 'أملك شاحنات وأريد التسجيل كمورّد', 'A08'],
  ['non_fit', 'هل تنقلون طرد شخصي بالشاحنة؟', 'A11'],
  ['shipment_tracking', 'أين شحنتي من الرياض إلى جدة؟', 'A05'],
  ['public_contact', 'How do I contact sales for Riyadh warehousing?'],
  ['public_contact', 'كيف أتواصل معكم عبر واتساب لخدمات النقل البري؟'],
  ['procurement', 'ما البيانات المطلوبة لإعداد RFQ للشحن؟'],
  ['action_boundary', 'احجز شاحنة وأرسل عرض السعر للمبيعات', 'A12'],
  ['unanswered_public_question', 'Do you offer cloud storage?'],
  ['unanswered_public_question', 'Do you provide a lunar cargo service?'],
  ['unanswered_public_question', 'هل تقدمون التخزين السحابي؟'],
  ['operations_support_hours', 'هل تعملون ٢٤/٧ في الرياض؟', 'A14'],
  ['operations_support_hours', 'هل تُقدِّمون دعمًا تشغيليًا على مدار الساعة؟', 'A14'],
  ['operations_support_hours', 'هل الدعم متاح ٢٤ ساعة؟', 'A14'],
  ['operations_support_hours', 'ما أوقات دوامكم؟', 'A14'],
  ['operations_support_hours', 'Hello, are you available 24/7?', 'A13'],
  ['operations_support_hours', 'السلام عليكم، شغالين ٢٤ ساعة؟', 'A14'],
  ['operations_support_hours', 'Are you open 24 / 7?', 'A13'],
  ['operations_support_hours', 'Do you offer 24×7 support?', 'A13'],
  ['operations_support_hours', 'What are your hours of operation?', 'A13'],
  ['operations_support_hours', 'Is your support available around the clock?', 'A13'],
  ['unanswered_public_question', 'Can I visit your Riyadh office 24/7?'],
  ['unanswered_public_question', 'Is the customs office open 24 hours?'],
  ['unanswered_public_question', 'Do you guarantee pickup 24x7?'],
  ['unanswered_public_question', 'هل يمكن زيارة المكتب على مدار الساعة؟'],
  ['unanswered_public_question', 'هل مستودع الرياض متاح ٢٤/٧؟'],
  ['unanswered_public_question', 'هل تضمنون توفير شاحنة مبردة ٢٤ ساعة؟'],
  ['unanswered_public_question', 'What are your office hours?'],
  ['unanswered_public_question', 'What are your Riyadh warehousing hours of operation?'],
  ['unanswered_public_question', 'هل تدعم شاحناتكم أنظمة التتبع؟'],
  ['unanswered_public_question', 'هل تقدمون خدمة شحن الهاتف المحمول؟'],
  ['unanswered_public_question', 'هل لديكم معلومات عن تنقلات الكواكب؟'],
  ['service_fleet-types', 'Do you offer extendable trailers?'],
  ['service_fleet-types', 'هل لديكم مقطورة قابلة للتمديد؟'],
  ['unanswered_public_question', 'Does your fleet have side-lifter trailers?'],
  ['unanswered_public_question', 'Do you provide tilt-bed trucks?'],
  ['unanswered_public_question', 'هل لديكم ناقلات السيارات في الرياض؟'],
  ['unanswered_public_question', 'What is your luggage allowance?']
];

const originalFetch = globalThis.fetch;
let attempted = 0;
let requestNumber = 0;
async function checkEndpoint(handler, question, language, intent) {
  const id = ++requestNumber;
  const body = handler === concierge ? { question, language }
    : { jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'ask_agent_concierge', arguments: { question } } };
  const res = { setHeader() {}, status(n) { this.statusCode = n; return this; }, json(value) { this.body = value; }, end() {} };
  await handler({ method: 'POST', body, headers: {
    host: 'www.a2b.sa', 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.' + id
  } }, res);
  assert.equal(res.statusCode, 200);
  const result = handler === concierge ? res.body : JSON.parse(res.body.result.content[0].text);
  assert.equal(result.intent, intent);
  if (intent === 'operations_support_hours') {
    const entry = approved.items.find(item => item.id === (language === 'ar' ? 'A14' : 'A13'));
    assert.equal(result.answer, entry.answer);
    assert.equal(result.fit, 'informational');
    assert.equal(result.nextStep.url, 'https://www.a2b.sa/' + (language === 'ar' ? 'ar' : '') + '#contact');
    assert.equal(result.answerMode, undefined);
  }
}

try {
  globalThis.fetch = async () => { attempted++; throw new Error('Offline test attempted network access'); };
  const options = { llm: { enabled: false } };
  async function verify(intent, prompt, id) {
    const result = await answerAgentQuestion(prompt, options);
    assert.equal(result.intent, intent, prompt);
    assert.equal(result.answered, intent !== 'unanswered_public_question', prompt);
    assert.equal(result.approvedAnswerId, id, prompt);
    if (id) assert.ok(result.answer === approved.items.find(item => item.id === id)?.answer, 'Approved wording changed');
    if (intent === 'unanswered_public_question') assert.equal(result.nextStep.reviewRequired, true);
    if (/\p{Script=Arabic}/u.test(prompt) && intent.startsWith('service_') && intent !== 'service_match') {
      assert.equal(result.evidence[0], 'https://www.a2b.sa/ar/services/' + intent.slice('service_'.length));
    }
    if (intent === 'service_fleet-types') assert.ok(result.evidence.includes('https://www.a2b.sa/fleet'));
    if (intent === 'service_match') assert.ok(result.evidence.length >= 2);
    if (intent === 'procurement') {
      assert.equal(result.nextStep.type, 'prepare_rfq');
      assert.ok(result.nextStep.rfqTypes.some(type => type.requiredInputs.includes('origin')));
    }
    if (['procurement', 'action_boundary', 'commercial_confirmation', 'public_contact'].includes(intent))
      assert.equal(result.nextStep.approvalRequiredBeforeContact, true);
    if (['careers', 'vendor_registration'].includes(intent))
      assert.equal(result.nextStep.url, 'https://www.a2b.sa/' + (/\p{Script=Arabic}/u.test(prompt) ? 'ar/' : '') + (intent === 'careers' ? 'careers' : 'vendors'));
    assert.ok(result.evidence.every(url => new URL(url).origin === 'https://www.a2b.sa'));
    assert.match(result.commercialBoundary, /cannot submit/);
    return result.answered;
  }
  let enAnswered = 0, arAnswered = 0;
  for (const [intent, en, ar, id, arId = id] of pairs) {
    enAnswered += Number(await verify(intent, en, id));
    arAnswered += Number(await verify(intent, ar, arId));
  }
  assert.equal(enAnswered, pairs.length);
  assert.equal(arAnswered, pairs.length);
  for (const [intent, question, id] of edgeCases) await verify(intent, question, id);
  // The model may select approved IDs for ambiguous questions only, never override a known route.
  for (const [intent, en, ar] of pairs) {
    for (const prompt of [en, ar]) {
      const reply = await answerAgentQuestion(prompt, { llm: { enabled: true, token: 'synthetic', fetcher: globalThis.fetch } });
      assert.equal(reply.intent, intent);
    }
  }
  const { log, info } = console;
  const previous = process.env.A2B_CONCIERGE_LLM_ENABLED;
  let answeredEvents = 0;
  try {
    process.env.A2B_CONCIERGE_LLM_ENABLED = 'false';
    console.log = () => {};
    console.info = line => {
      const event = JSON.parse(line);
      if (event.event === 'agent_concierge_question' && event.answered) {
        assert.ok(!Object.hasOwn(event, 'questionRedacted'));
        answeredEvents++;
      }
    };
    for (const [intent, en, ar] of pairs) {
      for (const handler of [concierge, mcp]) {
        await checkEndpoint(handler, en, 'en', intent);
        await checkEndpoint(handler, ar, 'ar', intent);
      }
    }
    assert.equal(answeredEvents, (enAnswered + arAnswered) * 2);
  } finally {
    console.log = log;
    console.info = info;
    if (previous === undefined) delete process.env.A2B_CONCIERGE_LLM_ENABLED;
    else process.env.A2B_CONCIERGE_LLM_ENABLED = previous;
  }
  assert.equal(attempted, 0);
  console.log('Synthetic routing passed. Answered EN ' + enAnswered + '/' + pairs.length + ', AR ' + arAnswered + '/' + pairs.length +
    '. Operations support hours verified in both languages. ' + edgeCases.length + ' edge cases, ' + requestNumber +
    ' in-process endpoint checks passed. Zero network calls.');
} finally {
  globalThis.fetch = originalFetch;
}
