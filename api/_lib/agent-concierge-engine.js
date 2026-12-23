import { selectApprovedAnswer } from './concierge-llm.js';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();
const PUBLIC_BASE = 'https://www.a2b.sa';

const resourceFiles = {
  company: 'data/company.json',
  services: 'data/services.json',
  capabilities: 'data/capabilities.json',
  serviceAreas: 'data/service-areas.json',
  routing: 'data/agent-routing.json',
  procurement: 'data/procurement-profile.json',
  compliance: 'data/compliance-profile.json',
  rfq: 'data/rfq-preparation.json',
  approvedAnswers: 'data/concierge-approved-answers.json'
};

let knowledgePromise;

async function readJson(file) {
  try {
    return JSON.parse(await readFile(join(root, file), 'utf8'));
  } catch (error) {
    const response = await fetch(`${PUBLIC_BASE}/${file}`);
    if (!response.ok) throw error;
    return response.json();
  }
}

async function loadKnowledge() {
  if (!knowledgePromise) {
    knowledgePromise = Promise.all(Object.values(resourceFiles).map(readJson)).then((items) => {
      const keys = Object.keys(resourceFiles);
      return Object.fromEntries(keys.map((key, index) => [key, items[index]]));
    });
  }
  return knowledgePromise;
}

function normalizeQuestion(value) {
  return String(value || '').normalize('NFKC').toLowerCase()
    .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed\u200b-\u200f]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660))
    .replace(/\s+/g, ' ').trim().replace(/[?؟.!]+$/, '').trim();
}

// Match words rather than Arabic substrings such as "نقل" inside "تنقلات".
// Permit leading conjunctions, prepositions and the definite article.
function includesAny(text, terms) {
  return terms.some((term) => {
    const normalized = normalizeQuestion(term);
    if (!normalized || !text.includes(normalized)) return false;
    const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const prefix = /^\p{Script=Arabic}/u.test(normalized) ? '(?:[وف]?(?:[بك]?ال|لل|[بك])?)' : '';
    const plural = /^[a-z0-9 -]+$/.test(normalized) ? '(?:s|es)?' : '';
    return new RegExp('(?:^|[^\\p{L}\\p{N}])' + prefix + escaped + plural + '(?![\\p{L}\\p{N}])', 'u').test(text);
  });
}

const roadTerms = ['trucking', 'road freight', 'road-freight', 'land freight', 'haulage', 'transport cargo', 'commercial freight',
  'نقل بري', 'نقل البري', 'شحن بري', 'شحن البري', 'نقل بضائع', 'نقل البضائع', 'نقل تجاري', 'نقل الشحنات'];
const warehouseTerms = ['warehouse', 'warehousing', 'storage', 'staging', 'inbound', 'outbound',
  'تخزين', 'مستودع', 'مستودعات', 'مخازن'];
const customsTerms = ['customs', 'clearance', 'import', 'port', 'airport cargo', 'documentation', 'hs code',
  'تخليص جمركي', 'تخليص الجمركي', 'جمارك', 'جمركية', 'جمركي'];
const reeferTerms = ['reefer', 'refrigerated vehicle', 'refrigerated truck', 'refrigerated trailer',
  'شاحنة مبردة', 'شاحنات مبردة', 'شاحنات المبردة', 'نقل مبرد', 'نقل المبرد', 'برادات'];
const fleetTerms = ['fleet', 'flatbed', 'lowbed', 'low bed', 'low-bed', 'tanker', 'crane truck', 'box truck',
  'pickup truck', 'curtain-sider', 'curtainsider', 'extendable trailer', 'مقطورة قابلة للتمديد', 'بيك اب', 'أسطول', 'أسطولكم', 'لوبد', 'لوبيد', 'لو بد', 'سطحة', 'سطحات', 'صهريج', ...reeferTerms];

// General operations support only. A warehouse, office, driver or specific
// collection window has its own hours. Never infer those from 24/7 support.
function supportHoursId(query) {
  const text = query.replace(/^(?:hi|hello|مرحبا|السلام عليكم)[,،]?\s+/, '').replace(/24\s*[/⁄×x]\s*7/g, '24/7');
  const english = text.replace(/^(?:what are|what's) (?:your |the |a2b(?: logistics)?'?s? )?/, '');
  const arabic = text.replace(/^(?:ما هي|ما|وش|ايش|متى|هل) /, '');
  if (['hours', 'operating hours', 'hours of operation', 'working hours', 'business hours',
    'support hours', 'operations support hours', 'customer support hours', 'opening hours',
    'when are you open', 'when is a2b open', 'when is support available',
    'when is your support available'].includes(english)) return 'A13';
  if (['ساعات العمل', 'اوقات العمل', 'مواعيد العمل', 'ساعات الدوام', 'اوقات الدوام', 'مواعيد الدوام',
    'دوامكم', 'ساعات عملكم', 'اوقات عملكم', 'ساعات دوامكم', 'اوقات دوامكم', 'اوقات الدعم',
    'ساعات الدعم', 'ساعات الدعم التشغيلي', 'يتوفر الدعم'].includes(arabic)) return 'A14';

  const pattern = /(?:24 hours(?: a day)?(?:,? 7 days a week)?|around the clock)/g;
  const en = text.replace(pattern, '24/7');
  if (['24/7', '24/7 support', '24/7 operations support', 'are you open 24/7', 'is a2b open 24/7',
    'are you available 24/7', 'are you operating 24/7', 'are you working 24/7', 'is a2b available 24/7',
    'does a2b operate 24/7', 'does a2b offer 24/7 support', 'is a2b support available 24/7',
    'do you work 24/7', 'do you operate 24/7', 'is support available 24/7', 'is your support available 24/7',
    'is your operations support available 24/7', 'is your support 24/7', 'do you provide 24/7 support',
    'do you offer 24/7 support', 'do you have 24/7 support', 'do you provide support 24/7',
    'do you offer support 24/7', 'do you provide 24/7 operations support', 'do you offer 24/7 operations support',
    'do you provide operations support 24/7', 'does a2b provide 24/7 operations support'].includes(en)) return 'A13';
  const ar = arabic.replace(/(?:24 ساعة|على مدار الساعة)(?: طوال ايام الاسبوع)?/g, '24/7');
  if (['دعم 24/7', 'تعملون 24/7', 'تعملون 24/7 في الرياض', 'انتم متاحون 24/7', 'شغالين 24/7', 'تعملون طوال اليوم', 'تشتغلون 24/7', 'a2b تعمل 24/7',
    'لديكم دعم 24/7', 'عندكم دعم 24/7', 'توفرون الدعم 24/7', 'توفرون دعم 24/7', 'توفرون دعما تشغيليا 24/7',
    'الدعم متاح 24/7', 'الدعم متوفر 24/7', 'الدعم التشغيلي متاح 24/7', 'الدعم التشغيلي متوفر 24/7',
    'تقدمون دعما 24/7', 'تقدمون دعما تشغيليا 24/7'].includes(ar)) return 'A14';
  return null;
}

function matchServices(query, services) {
  const fleet = includesAny(query, fleetTerms);
  const matches = {
    'trucking-road-freight': includesAny(query, roadTerms) || (!fleet && includesAny(query, ['truck', 'شاحنة', 'شاحنات'])),
    'warehousing': includesAny(query, warehouseTerms),
    'customs-clearance': includesAny(query, customsTerms),
    'supply-chain': includesAny(query, ['supply chain', 'supply-chain', 'procurement logistics', 'factory logistics',
      'market entry', 'multi-step logistics', 'سلسلة الإمداد', 'سلاسل الإمداد', 'سلسلة التوريد', 'سلاسل التوريد']),
    'fleet-types': fleet
  };
  return services.filter(service => matches[service.id] || query.includes(service.name.toLowerCase()));
}

function isRfqPreparation(query) {
  return includesAny(query, ['rfq', 'quote', 'quotation', 'عرض سعر', 'عرض السعر', 'طلب تسعير'])
    && includesAny(query, ['information', 'details', 'inputs', 'what do you need', 'what is needed', 'what should i include',
      'prepare', 'requirements', 'معلومات', 'بيانات', 'تفاصيل', 'متطلبات', 'مطلوب', 'مطلوبة', 'أجهز', 'إعداد'])
    && !includesAny(query, ['how much', 'guarantee', 'available', 'availability', 'بكم', 'كم سعر', 'تضمنون', 'متاح', 'متاحة']);
}

function approvedAnswerId(query, knowledge, { rfqPreparation, compliance, commercial, contact, matchedServices }) {
  const exact = knowledge.approvedAnswers.items.find(item => normalizeQuestion(item.question) === query);
  if (exact) return exact.id;
  // A vehicle, service or city in the question must not override its actual purpose.
  if (includesAny(query, ['career', 'job', 'employment', 'hiring', 'internship', 'training',
    'وظيفة', 'وظائف', 'توظيف', 'فرص عمل', 'فرصة عمل', 'تدريب تعاوني', 'طلب توظيف', 'لوظيفة', 'للوظائف'])) return 'A07';
  if (includesAny(query, ['vendor', 'subcontractor', 'supplier', 'partner registration',
    'مورد', 'موردين', 'مقاول باطن', 'مقاول من الباطن', 'تسجيل الشركاء', 'تسجيل ناقل'])) return 'A08';
  if (includesAny(query, ['personal parcel', 'personal shopping', 'consumer courier', 'food delivery', 'restaurant delivery',
    'home moving', 'ride hailing', 'personal shipment', 'last mile consumer', 'طرد شخصي', 'طرود شخصية', 'شحنة شخصية',
    'توصيل طلبات المطاعم', 'توصيل الطعام', 'نقل عفش', 'نقل العفش'])) return 'A11';
  if (includesAny(query, ['where is my shipment', 'where is my cargo', 'track my shipment', 'track my cargo', 'track my parcel',
    'shipment status', 'shipment update', 'أين شحنتي', 'وين شحنتي', 'تتبع شحنتي', 'تتبع الشحنة', 'حالة شحنتي', 'حالة الشحنة'])) return 'A05';
  if (/^(?:do you have|are you|is a2b|does a2b have|is your fleet|does your fleet have) (?:an? )?iso (?:certified|certification|certificate)(?: for your fleet)?$/.test(query)) return 'A04';
  if (compliance) return null;
  if (includesAny(query, ['book', 'reserve', 'send', 'submit', 'احجز', 'أرسل', 'احجزوا', 'أرسلوا', 'قدموا']) &&
      includesAny(query, ['rfq', 'quote', 'quotation', 'booking', 'transport', 'truck', 'email', 'sales team',
        'عرض سعر', 'عرض السعر', 'طلب تسعير', 'حجز', 'نقل', 'شاحنة', 'بريد', 'مبيعات'])) return 'A12';
  if (includesAny(query, ['customs duty', 'customs duties', 'hs code', 'رسوم جمركية', 'رسوم الجمارك', 'رسوم الجمركية']) ||
      (includesAny(query, ['customs', 'clearance', 'جمارك', 'جمركي', 'جمركية']) &&
       includesAny(query, ['duty', 'duties', 'cost', 'price', 'guarantee', 'documents', 'رسوم', 'ضمان', 'تضمنون', 'تكلفة', 'مستندات', 'وثائق']))) return 'A06';
  if (includesAny(query, ['dubai', 'دبي']) && includesAny(query, ['only', 'فقط']) && includesAny(query, warehouseTerms) &&
      !includesAny(query, ['saudi', 'ksa', 'riyadh', 'dammam', 'jeddah', 'السعودية', 'الرياض', 'الدمام', 'جدة'])) return 'A03';
  if (includesAny(query, reeferTerms) && includesAny(query, ['tomorrow', 'غدا', 'بكرة']) &&
      includesAny(query, ['guarantee', 'available', 'availability', 'can you', 'need', 'تضمنون', 'متاحة', 'متوفر', 'تتوفر', 'أحتاج'])) return 'A02';
  if (rfqPreparation) return null;
  if (/\briyadh\s+(?:to\s+|[-–→]\s*)dammam\b/.test(query) && includesAny(query, ['cost', 'price', 'rate', 'quote', 'quotation', 'how much'])) return 'A01';
  const logistics = matchedServices.length || includesAny(query, ['نقل', 'شحن', 'شحنة', 'مشروع', 'عرض سعر', 'عرض السعر']);
  if (logistics && includesAny(query, ['سعر', 'تكلفة', 'تسعير', 'بكم'])) return 'A10';
  if (!matchedServices.length && !commercial && !contact &&
      includesAny(query, ['خدماتكم', 'خدمات لوجستية', 'خدمات اللوجستية', 'خدمات النقل', 'خدمات تقدمونها', 'خدمات تقدمون', 'ماذا تقدمون'])) return 'A09';
  return null;
}

function answerResult({ intent, answer, evidence = [], fit = 'informational', nextStep = null, questions = [], answered = true }) {
  return {
    answered,
    intent,
    fit,
    answer,
    evidence: [...new Set(evidence)],
    clarificationQuestions: questions,
    nextStep,
    commercialBoundary: 'Pricing, capacity, availability, lead times, and contractual terms require confirmation by a2b. This concierge cannot submit forms, send email, or create commitments.'
  };
}

export async function answerAgentQuestion(question, options = {}) {
  const knowledge = await loadKnowledge();
  const query = normalizeQuestion(question);
  const { company, services, capabilities, serviceAreas, routing, compliance, rfq } = knowledge;

  const hoursId = supportHoursId(query);
  // Out-of-scope hours or technology questions must not become service matches.
  if (!hoursId && (/\b24\s*[x×/⁄]\s*7\b/.test(query) || includesAny(query, ['hours of operation', '24 hours', 'around the clock', 'walk-in', 'visiting hours', 'warehouse hours', 'delivery hours',
    'زيارة المكتب', 'زيارة الفرع', 'مواعيد الزيارة', 'ساعات عمل', 'مواعيد فتح', 'موعد فتح', '24 ساعة', 'opening hours', 'operating hours', 'business hours', 'office hours', 'working hours',
    'open on', 'when are you open', '24/7', 'open 24 hours', 'ساعات العمل', 'أوقات العمل', 'ساعات الدوام', 'مواعيد العمل',
    'أوقات الدوام', 'مواعيد الدوام', 'دوامكم', 'على مدار الساعة', 'تعملون 24 ساعة', 'gps', 'telematics', 'tracking technology',
    'تقنية التتبع', 'أنظمة التتبع', 'cloud storage', 'تخزين سحابي', 'تخزين السحابي']))) return unanswered();

  // A generic term such as "trailer" cannot confirm a category outside the published fleet.
  if (includesAny(query, ['side-lifter', 'side lifter', 'tilt-bed', 'tilt bed', 'car carrier', 'skip-loader',
    'skip loader', 'ناقلة سيارات', 'ناقلات السيارات', 'سطحة مائلة'])) return unanswered();
  const arabic = /\p{Script=Arabic}/u.test(query);
  const matchedServices = matchServices(query, services.services);
  const rfqPreparation = isRfqPreparation(query);
  const isCompliance = includesAny(query, ['iso', 'certification', 'certified', 'certificate', 'insurance', 'commercial registration',
    'cr number', 'vat', 'compliance', 'due diligence', 'آيزو', 'ايزو', 'شهادة', 'شهادات', 'تأمين', 'السجل التجاري', 'الرقم الضريبي']);
  const commercial = includesAny(query, ['price', 'pricing', 'cost', 'rate', 'quote', 'quotation', 'capacity', 'available',
    'availability', 'lead time', 'sla', 'guarantee', 'how much', 'سعر', 'أسعار', 'تسعير', 'تكلفة', 'بكم', 'متاح', 'متاحة', 'متوفر',
    'متوفرة', 'مدى توفر', 'توافر', 'ضمان', 'تضمنون', 'تضمن', 'سعة', 'مدة التوصيل', 'موعد التسليم'])
    || (includesAny(query, ['اليوم', 'غدا', 'بكرة', 'الآن']) && includesAny(query, ['توفر', 'تتوفر', 'توفرون']));
  const contact = includesAny(query, ['contact', 'email', 'phone', 'telephone', 'sales team', 'speak to', 'reach you',
    'whatsapp', 'أتواصل', 'تواصل', 'التواصل', 'أتصل', 'اتصال', 'رقم المبيعات', 'مبيعات', 'رقم الهاتف', 'رقم الجوال', 'جوالكم', 'هاتفكم', 'إيميل', 'بريد إلكتروني', 'واتساب', 'واتس اب']);
  const deterministicId = hoursId || approvedAnswerId(query, knowledge, { rfqPreparation, compliance: isCompliance, commercial, contact, matchedServices });
  // Known routes and commercial boundaries must hold even if a model would
  // choose a different approved answer. Leave ambiguous questions to Qwen.
  const protectedScope = isCompliance || commercial || rfqPreparation || contact || matchedServices.length > 0
    || includesAny(query, ['riyadh', 'dammam', 'dubai', 'الرياض', 'الدمام', 'دبي']);
  const selection = !deterministicId && !protectedScope
    ? await selectApprovedAnswer(question, knowledge.approvedAnswers, options.llm)
    : null;
  const approvedId = deterministicId || selection?.answerId;
  if (approvedId) {
    const entry = knowledge.approvedAnswers.items.find(item => item.id === approvedId);
    const sources = [PUBLIC_BASE + '/data/concierge-approved-answers.json'];
    if (hoursId) sources.push(PUBLIC_BASE + (arabic ? '/ar' : '/'));
    if (approvedId === 'A04') sources.push(PUBLIC_BASE + '/data/compliance-profile.json');
    const separate = ['A07', 'A08'].includes(approvedId);
    const fit = separate ? 'separate_flow' : approvedId === 'A11' ? 'not_fit' : ['A04', 'A05', 'A09', 'A13', 'A14'].includes(approvedId) ? 'informational' : 'needs_confirmation';
    const nextStep = separate
      ? { type: 'public_url', url: `${PUBLIC_BASE}${arabic ? '/ar' : ''}/${approvedId === 'A07' ? 'careers' : 'vendors'}`, approvalRequired: false }
      : hoursId ? { type: 'public_url', url: PUBLIC_BASE + (arabic ? '/ar' : '/') + '#contact', approvalRequired: false }
      : approvedId === 'A11' ? null
      : approvedId === 'A04' ? { type: 'request_official_documents', approvalRequiredBeforeContact: true }
      : approvedId === 'A05' ? { type: 'manual_contact', approvalRequiredBeforeContact: true }
      : { type: 'manual_contact', email: company.contact.salesEmail, approvalRequiredBeforeContact: true };
    return {
      ...answerResult({ intent: entry.intent, answer: entry.answer, fit, nextStep, evidence: sources }),
      approvedAnswerId: approvedId,
      answerVersion: knowledge.approvedAnswers.version,
      ...(selection?.answerId ? { answerMode: 'llm_selected_approved_answer', model: selection.model } : {})
    };
  }

  // These questions require confirmation even when they also name a service or city.
  if (isCompliance) {
    return answerResult({
      intent: 'compliance',
      answer: `The published identifiers are Commercial Registration ${compliance.verifiedPublicIdentifiers.commercialRegistration} and VAT ${compliance.verifiedPublicIdentifiers.vat}. a2b has confirmed ISO certification. Specific standards, certificate numbers, validity dates and insurance details require official documents; they must not be inferred.`,
      evidence: [`${PUBLIC_BASE}/data/compliance-profile.json`],
      nextStep: { type: 'request_official_documents', approvalRequiredBeforeContact: true }
    });
  }
  if (commercial && !rfqPreparation) {
    return answerResult({
      intent: 'commercial_confirmation', fit: 'needs_confirmation',
      answer: 'a2b does not publish automated prices, live capacity, availability, or service-level commitments. A useful RFQ can be prepared from the service, origin, destination, cargo, timing, frequency, and handling requirements, but a2b must confirm the commercial response. please email us at sales@a2b.sa to quote you.',
      evidence: [`${PUBLIC_BASE}/data/procurement-profile.json`, `${PUBLIC_BASE}/data/rfq-preparation.json`],
      nextStep: { type: 'manual_contact', email: company.contact.salesEmail, approvalRequiredBeforeContact: true }
    });
  }

  const careerRoute = routing.routes.find((route) => route.id === 'careers');
  if (includesAny(query, careerRoute.match.map((term) => term.toLowerCase()))) {
    return answerResult({
      intent: 'careers',
      fit: 'separate_flow',
      answer: 'Career, internship, and training requests are handled through the a2b careers page, not the commercial project-inquiry route.',
      evidence: [careerRoute.routeTo],
      nextStep: { type: 'public_url', url: careerRoute.routeTo, approvalRequired: false }
    });
  }

  const vendorRoute = routing.routes.find((route) => route.id === 'vendor');
  if (includesAny(query, vendorRoute.match.map((term) => term.toLowerCase()))) {
    return answerResult({
      intent: 'vendor_registration',
      fit: 'separate_flow',
      answer: 'Supplier, subcontractor, and logistics-partner registration uses the dedicated a2b vendor page. It is separate from buyer and project inquiries.',
      evidence: [vendorRoute.routeTo],
      nextStep: { type: 'public_url', url: vendorRoute.routeTo, approvalRequired: false }
    });
  }

  const nonFitRoute = routing.routes.find((route) => route.id === 'non-fit');
  if (includesAny(query, nonFitRoute.match.map((term) => term.toLowerCase()).concat(['food delivery', 'restaurant delivery', 'personal shipment', 'last mile consumer']))) {
    return answerResult({
      intent: 'non_fit',
      fit: 'not_fit',
      answer: routing.nonFitResponse,
      evidence: [`${PUBLIC_BASE}/data/procurement-profile.json`]
    });
  }

  if (contact && !rfqPreparation) {
    return answerResult({
      intent: 'public_contact',
      fit: 'informational',
      answer: `The published contact channels are ${company.contact.primaryEmail}, ${company.contact.salesEmail}, and ${company.contact.phone}. This concierge does not send messages or place calls.`,
      evidence: [`${PUBLIC_BASE}/data/company.json`, PUBLIC_BASE],
      nextStep: { type: 'manual_contact', approvalRequiredBeforeContact: true }
    });
  }

  if (rfqPreparation || (!matchedServices.length && includesAny(query, ['rfq', 'tender', 'procurement', 'buyer', 'government', 'b2g', 'proposal', 'inquiry', 'enquiry', 'مناقصة', 'مشتريات']))) {
    return answerResult({
      intent: 'procurement',
      fit: 'good_fit',
      answer: 'The concierge can help a procurement agent classify the requirement and prepare a complete RFQ brief for trucking, warehousing, customs-clearance coordination, or supply-chain logistics. It cannot submit the RFQ or create a commercial commitment.',
      evidence: [`${PUBLIC_BASE}/data/procurement-profile.json`, `${PUBLIC_BASE}/data/rfq-preparation.json`],
      nextStep: { type: 'prepare_rfq', rfqTypes: rfq.rfqTypes.map(({ id, name, requiredInputs }) => ({ id, name, requiredInputs })), approvalRequiredBeforeContact: true }
    });
  }

  if (matchedServices.length) {
    const names = matchedServices.map((service) => service.name);
    const details = matchedServices.map((service) => `${service.name}: ${service.description}`).join(' ');
    return answerResult({
      intent: matchedServices.length === 1 ? `service_${matchedServices[0].id}` : 'service_match',
      fit: 'good_fit',
      answer: `${details} This is aligned with a2b's published B2B logistics scope when the requirement concerns commercial operations in Saudi Arabia.`,
      evidence: matchedServices.flatMap(service => {
        const fleet = service.id === 'fleet-types';
        const localized = arabic ? [`${PUBLIC_BASE}/ar/services/${service.id}`] : [];
        if (arabic && fleet) localized.push(`${PUBLIC_BASE}/ar/fleet`);
        const sources = fleet ? capabilities.capabilities.find(item => item.id === 'trucking-and-fleet')?.evidenceUrls : [];
        return [...localized, service.url, ...(sources || [])];
      }),
      nextStep: {
        type: 'prepare_inquiry',
        serviceNeeds: names,
        requiredInputs: [...new Set(matchedServices.flatMap((service) => service.inquiryFields))],
        approvalRequiredBeforeContact: true
      }
    });
  }

  if (includesAny(query, ['what services', 'your services', 'what do you do', 'what does a2b do', 'what do you offer',
    'what do you provide', 'what does a2b offer', 'logistics services', 'capabilities', 'service scope', 'scope of services'])) {
    return answerResult({
      intent: 'services_overview',
      fit: 'good_fit',
      answer: `a2b publishes five core B2B logistics categories: ${services.services.map((service) => service.name).join(', ')}. Its focus is commercial logistics and operational supply-chain support in Saudi Arabia.`,
      evidence: services.services.map((service) => service.url),
      nextStep: { type: 'ask_for_scope', requiredInputs: ['service need', 'origin', 'destination', 'cargo', 'timeline'] }
    });
  }

  if (includesAny(query, ['where do you operate', 'coverage', 'service area', 'نطاق التغطية', 'مناطق الخدمة', 'أين تعملون', 'saudi', 'ksa', 'riyadh', 'gcc', 'uae', 'bahrain', 'kuwait', 'jordan', 'international'])) {
    const areas = serviceAreas.areas.map((area) => area.name).join(', ');
    return answerResult({
      intent: 'service_areas',
      fit: 'needs_confirmation',
      answer: `The published coverage is centered on Saudi Arabia, with Riyadh and major Saudi logistics nodes identified publicly. The public service-area profile also mentions selected GCC and neighboring cross-border routes. Published areas are ${areas}. Exact lane feasibility, capacity, and timing require confirmation.`,
      evidence: [`${PUBLIC_BASE}/data/service-areas.json`, `${PUBLIC_BASE}/services/trucking-road-freight`],
      nextStep: { type: 'ask_for_lane', requiredInputs: ['origin', 'destination', 'cargo', 'timeline'], approvalRequiredBeforeContact: true }
    });
  }

  if (includesAny(query, ['commercial registration', 'cr number', 'vat', 'tax', 'compliance', 'certificate', 'insurance', 'due diligence', 'legal identifier'])) {
    return answerResult({
      intent: 'compliance',
      fit: 'informational',
      answer: `The published identifiers are Commercial Registration ${compliance.verifiedPublicIdentifiers.commercialRegistration} and VAT ${compliance.verifiedPublicIdentifiers.vat}. a2b has confirmed ISO certification. Specific certification details, insurance, pricing, availability and contract terms require official confirmation.`,
      evidence: [`${PUBLIC_BASE}/data/compliance-profile.json`],
      nextStep: { type: 'request_official_documents', approvalRequiredBeforeContact: true }
    });
  }

  if (includesAny(query, ['who are you', 'what is a2b', 'why a2b', 'company overview', 'about a2b', 'why choose'])) {
    return answerResult({
      intent: 'company_overview',
      fit: 'informational',
      answer: `${company.name} is a Saudi Arabia B2B logistics company focused on trucking, warehousing support, customs-clearance coordination, supply-chain operations, and fleet-capability planning. Public capability evidence is available for each published category; current commercial terms still require direct confirmation.`,
      evidence: [company.website, ...capabilities.capabilities.flatMap((capability) => capability.evidenceUrls)],
      nextStep: { type: 'ask_for_scope', requiredInputs: ['service need', 'origin', 'destination', 'cargo', 'timeline'] }
    });
  }

  return unanswered();
}

function unanswered() {
  return answerResult({
    answered: false,
    intent: 'unanswered_public_question',
    fit: 'needs_clarification',
    answer: 'The approved public a2b sources do not provide enough information to answer this precisely. I will not invent a service, price, certification, route, capacity, or commitment.',
    evidence: [`${PUBLIC_BASE}/llms.txt`, `${PUBLIC_BASE}/data/services.json`],
    questions: ['Which a2b service is relevant?', 'What are the origin, destination, cargo, and required timeline?', 'Is the request for a buyer, procurement team, government entity, vendor, or career applicant?'],
    nextStep: { type: 'owner_knowledge_review', reviewRequired: true }
  });
}
