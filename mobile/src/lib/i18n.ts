import type { AVPUState, LanguageCode, TriageStepOut } from "../types/contracts";

export interface MobileStrings {
  badge: string;
  title: string;
  subtitle: string;
  corridorTag: string;
  tabs: {
    guard: string;
    triage: string;
    offline: string;
    status: string;
  };
  simCrashBtn: string;
  simPotholeBtn: string;
  simDeadZoneBtn: string;
  cancelWindowTitle: string;
  cancelBtn: string;
  countdownSpeech: string;
  dispatchLockedTitle: string;
  potholeRejectedTitle: string;
  potholeRejectedSub: string;
  legalHeadline: string;
  legalLawRef: string;
  legalBody: string;
  pmRahatTitle: string;
  pmRahatBody: string;
  triageTitle: string;
  triageSubtitle: string;
  qAvpu: string;
  avpuLabels: Record<AVPUState, { short: string; desc: string }>;
  qAirway: string;
  qBleeding: string;
  qHelmet: string;
  yes: string;
  no: string;
  submitTriageBtn: string;
  voiceReadBtn: string;
  voiceStopBtn: string;
  offlineCardTitle: string;
  offlineCardSub: string;
  sendSmsBtn: string;
  copySmsBtn: string;
  copiedLabel: string;
  decodeTestBtn: string;
  bytesLabel: string;
  checksumLabel: string;
  speechLang: string;
}

export const MOBILE_I18N: Record<LanguageCode, MobileStrings> = {
  en: {
    badge: "PRANA-108 FIELD APP",
    title: "Crash Guard & Bystander SOS",
    subtitle: "Stay calm. You are legally protected. Follow step-by-step checks.",
    corridorTag: "NH-16 Khordha–Bhubaneswar–Cuttack",
    tabs: {
      guard: "Guard",
      triage: "Triage",
      offline: "Offline SOS",
      status: "108 Status",
    },
    simCrashBtn: "Simulate Highway Crash (8.4G)",
    simPotholeBtn: "Test Pothole Filter (Ignored)",
    simDeadZoneBtn: "Simulate Rural Dead-Zone",
    cancelWindowTitle: "Crash Detected — Dispatching 108 in",
    cancelBtn: "FALSE ALARM — CANCEL SOS",
    countdownSpeech: "Crash detected, dispatching 108 in 10 seconds",
    dispatchLockedTitle: "108 DISPATCH LOCKED & ACTIVE",
    potholeRejectedTitle: "Deep Pothole Rejected — Not a Crash",
    potholeRejectedSub:
      "Vertical Z-axis impulse + low-freq suspension thump filtered out. Zero false dispatch.",
    legalHeadline: "You Are Protected: Section 134A Good Samaritan & Rah-Veer",
    legalLawRef: "Motor Vehicles Act Sec. 134A • MoRTH Rah-Veer ₹25,000",
    legalBody:
      "No police harassment, no forced detention, no hospital billing liability. You do NOT have to reveal your name or pay anything.",
    pmRahatTitle: "PM-RAHAT ₹1.5L Cashless Cover",
    pmRahatBody:
      "Up to ₹1,50,000 cashless golden-hour trauma stabilization at empanelled trauma hospitals.",
    triageTitle: "15-Second Bystander Triage",
    triageSubtitle: "Tap the 4 quick checks below for tailored voice instructions.",
    qAvpu: "Is the victim awake or responding?",
    avpuLabels: {
      A: { short: "Awake", desc: "Eyes open, speaking" },
      V: { short: "Voice", desc: "Responds when called" },
      P: { short: "Pain", desc: "Moves only to touch" },
      U: { short: "Unconscious", desc: "No response at all" },
    },
    qAirway: "Is the victim breathing OK?",
    qBleeding: "Is there heavy bleeding?",
    qHelmet: "Helmet still on / neck injury?",
    yes: "YES",
    no: "NO",
    submitTriageBtn: "Send Triage & Update 108 ER",
    voiceReadBtn: "Read Instructions Aloud",
    voiceStopBtn: "Stop Voice",
    offlineCardTitle: "Offline <160-Byte SMS & QR SOS",
    offlineCardSub:
      "Compact 31-byte binary packet + CRC-16 checksum (with blood group & pre-op flags) for zero-internet rural dead zones.",
    sendSmsBtn: "Send Emergency SMS (No Internet)",
    copySmsBtn: "Copy SMS Payload",
    copiedLabel: "Copied!",
    decodeTestBtn: "Verify Decode via 108 Gateway",
    bytesLabel: "Payload Size",
    checksumLabel: "CRC-16 Checksum",
    speechLang: "en-IN",
  },
  hi: {
    badge: "प्रण-108 फ़ील्ड ऐप",
    title: "क्रैश गार्ड और राहगीर SOS",
    subtitle: "शांत रहें। आप कानूनन सुरक्षित हैं। नीचे दिए सरल चरण अपनाएँ।",
    corridorTag: "NH-16 खुर्दा–भुवनेश्वर–कटक कॉरिडोर",
    tabs: {
      guard: "गार्ड",
      triage: "ट्रायेज",
      offline: "ऑफ़लाइन",
      status: "108 स्थिति",
    },
    simCrashBtn: "हाईवे दुर्घटना सिमुलेट करें (8.4G)",
    simPotholeBtn: "गड्ढा फ़िल्टर टेस्ट (अनदेखा)",
    simDeadZoneBtn: "ग्रामीण नो-नेटवर्क डेमो",
    cancelWindowTitle: "दुर्घटना दर्ज — 108 एम्बुलेंस लॉक होने में",
    cancelBtn: "गलत अलार्म — SOS रद्द करें",
    countdownSpeech: "दुर्घटना दर्ज की गई है, 10 सेकंड में 108 एम्बुलेंस भेजी जा रही है",
    dispatchLockedTitle: "108 एम्बुलेंस डिस्पैच लॉक और सक्रिय",
    potholeRejectedTitle: "गहरा गड्ढा खारिज — यह दुर्घटना नहीं है",
    potholeRejectedSub:
      "वर्टिकल झटका और कम-फ़्रीक्वेंसी धमाका फ़िल्टर किया गया। कोई झूठा अलार्म नहीं।",
    legalHeadline: "आप सुरक्षित हैं: धारा 134A गुड समैरिटन व राह-वीर सुरक्षा",
    legalLawRef: "मोटर वाहन अधिनियम धारा 134A • राह-वीर ₹25,000",
    legalBody:
      "पुलिस पूछताछ या अस्पताल बिल का कोई दबाव नहीं। आपको नाम बताना या कोई पैसा देना अनिवार्य नहीं है।",
    pmRahatTitle: "PM-RAHAT ₹1.5L कैशलेस कवर",
    pmRahatBody:
      "सूचीबद्ध ट्रॉमा अस्पतालों में ₹1,50,000 तक कैशलेस आपातकालीन उपचार।",
    triageTitle: "15-सेकंड राहगीर ट्रायेज जांच",
    triageSubtitle: "तुरंत बोलकर निर्देश सुनने के लिए नीचे के 4 विकल्प चुनें।",
    qAvpu: "क्या घायल व्यक्ति होश में है या जवाब दे रहा है?",
    avpuLabels: {
      A: { short: "होश में", desc: "आँखें खुली, बोल रहा है" },
      V: { short: "आवाज़ पर", desc: "बुलाने पर हरकत" },
      P: { short: "दर्द पर", desc: "केवल छूने पर हरकत" },
      U: { short: "बेहोश", desc: "कोई प्रतिक्रिया नहीं" },
    },
    qAirway: "क्या घायल सामान्य सांस ले रहा है?",
    qBleeding: "क्या बहुत तेज़ खून बह रहा है?",
    qHelmet: "क्या हेलमेट अभी पहना है?",
    yes: "हाँ",
    no: "नहीं",
    submitTriageBtn: "लाइव ट्रायेज भेजें (108 ER)",
    voiceReadBtn: "निर्देश ज़ोर से सुनें",
    voiceStopBtn: "आवाज़ रोकें",
    offlineCardTitle: "ऑफ़लाइन <160-बाइट SMS / QR SOS",
    offlineCardSub: "बिना इंटरनेट क्षेत्र के लिए CRC-16 चेकसम वाला 29-बाइट SOS पैकेट।",
    sendSmsBtn: "आपातकालीन SMS भेजें (बिना इंटरनेट)",
    copySmsBtn: "SMS कोड कॉपी करें",
    copiedLabel: "कॉपी हो गया!",
    decodeTestBtn: "108 गेटवे डिकोड जांचें",
    bytesLabel: "पैकेट आकार",
    checksumLabel: "CRC-16 चेकसम",
    speechLang: "hi-IN",
  },
  or: {
    badge: "PRANA-108 ଫିଲ୍ଡ ଆପ୍",
    title: "କ୍ରାସ୍ ଗାର୍ଡ ଓ ଆପତ୍‌କାଳୀନ SOS",
    subtitle: "ଶାନ୍ତ ରୁହନ୍ତୁ । ଆପଣ ଆଇନତଃ ସୁରକ୍ଷିତ । ନିମ୍ନୋକ୍ତ ପଦକ୍ଷେପ ଅନୁସରଣ କରନ୍ତୁ ।",
    corridorTag: "NH-16 ଖୋର୍ଦ୍ଧା–ଭୁବନେଶ୍ୱର–କଟକ କରିଡର",
    tabs: {
      guard: "ଗାର୍ଡ",
      triage: "ଟ୍ରାୟେଜ୍",
      offline: "ଅଫଲାଇନ୍",
      status: "108 ସ୍ଥିତି",
    },
    simCrashBtn: "ହାଇୱେ ଦୁର୍ଘଟଣା ସିମୁଲେଟ୍ (8.4G)",
    simPotholeBtn: "ଖାଲ ଫିଲ୍ଟର ଟେଷ୍ଟ (ଅଣଦେଖା)",
    simDeadZoneBtn: "ଗ୍ରାମୀଣ ନୋ-ନେଟୱାର୍କ ଡେମୋ",
    cancelWindowTitle: "ଦୁର୍ଘଟଣା ଚିହ୍ନଟ — 108 ଆମ୍ବୁଲାନ୍ସ ଲକ୍ ହେବାକୁ",
    cancelBtn: "ଭୁଲ୍ ଆଲାର୍ମ — SOS ବାତିଲ୍ କରନ୍ତୁ",
    countdownSpeech: "ଦୁର୍ଘଟଣା ଚିହ୍ନଟ ହୋଇଛି, ୧୦ ସେକେଣ୍ଡରେ ୧୦୮ ଆମ୍ବୁଲାନ୍ସ ପଠାଯାଉଛି",
    dispatchLockedTitle: "108 ଆମ୍ବୁଲାନ୍ସ ଡିସପ୍ୟାଚ୍ ସକ୍ରିୟ",
    potholeRejectedTitle: "ଗଭୀର ଖାଲ ପ୍ରତ୍ୟାଖ୍ୟାନ — ଏହା ଦୁର୍ଘଟଣା ନୁହେଁ",
    potholeRejectedSub:
      "ଭର୍ଟିକାଲ୍ ଝଟକା ଫିଲ୍ଟର ହୋଇଛି । କୌଣସି ଭୁଲ୍ ଆଲାର୍ମ ପଠାଯାଇନାହିଁ ।",
    legalHeadline: "ଆପଣ ସୁରକ୍ଷିତ: ଧାରା 134A ଗୁଡ୍ ସମାରିଟାନ୍ ଓ ରାହ-ବୀର ସୁରକ୍ଷା",
    legalLawRef: "ମୋଟର ଯାନ ଆଇନ ଧାରା 134A • ରାହ-ବୀର ₹25,000",
    legalBody:
      "ପୋଲିସ ହଇରାଣ କିମ୍ବା ଡାକ୍ତରଖାନା ବିଲ୍ ଦାୟିତ୍ୱ ନାହିଁ । ଆପଣଙ୍କୁ ନିଜ ନାମ କହିବାକୁ କିମ୍ବା ଟଙ୍କା ଦେବାକୁ ପଡ଼ିବ ନାହିଁ ।",
    pmRahatTitle: "PM-RAHAT ₹1.5L କ୍ୟାସଲେସ୍ ସୁରକ୍ଷା",
    pmRahatBody:
      "ତାଲିକାଭୁକ୍ତ ଟ୍ରମା ହସ୍ପିଟାଲରେ ₹1,50,000 ପର୍ଯ୍ୟନ୍ତ ନଗଦବିହୀନ ଚିକିତ୍ସା ।",
    triageTitle: "15-ସେକେଣ୍ଡ ଡାକ୍ତରୀ ଯାଞ୍ଚ",
    triageSubtitle: "ତୁରନ୍ତ ଭଏସ୍ ନିର୍ଦ୍ଦେଶ ଶୁଣିବା ପାଇଁ 4ଟି ବିକଳ୍ପ ବାଛନ୍ତୁ ।",
    qAvpu: "ଆହତ ବ୍ୟକ୍ତି ସଚେତନ ଅଛନ୍ତି କି?",
    avpuLabels: {
      A: { short: "ସଚେତନ", desc: "ଆଖି ଖୋଲା, କଥା କହୁଛନ୍ତି" },
      V: { short: "ଡାକରେ", desc: "ଡାକିଲେ ହଲୁଛନ୍ତି" },
      P: { short: "ଯନ୍ତ୍ରଣାରେ", desc: "କେବଳ ଛୁଇଁଲେ ହଲୁଛନ୍ତି" },
      U: { short: "ଅଚେତ", desc: "କୌଣସି ପ୍ରତିକ୍ରିୟା ନାହିଁ" },
    },
    qAirway: "ଆହତ ସ୍ୱାଭାବିକ ନିଶ୍ୱାସ ନେଉଛନ୍ତି କି?",
    qBleeding: "ଅତ୍ୟଧିକ ରକ୍ତସ୍ରାବ ହେଉଛି କି?",
    qHelmet: "ହେଲମେଟ୍ ଏବେ ବି ପିନ୍ଧିଛନ୍ତି କି?",
    yes: "ହଁ",
    no: "ନା",
    submitTriageBtn: "ଟ୍ରାୟେଜ୍ ପଠାନ୍ତୁ (108 ER)",
    voiceReadBtn: "ନିର୍ଦ୍ଦେଶ ଶୁଣନ୍ତୁ",
    voiceStopBtn: "ଭଏସ୍ ବନ୍ଦ କରନ୍ତୁ",
    offlineCardTitle: "ଅଫଲାଇନ୍ <160-ବାଇଟ୍ SMS / QR SOS",
    offlineCardSub: "ବିନା ନେଟୱାର୍କ ଅଞ୍ଚଳ ପାଇଁ CRC-16 ଚେକସମ୍ ସହିତ 29-ବାଇଟ୍ SOS ଡାଟା ।",
    sendSmsBtn: "ଆପତ୍‌କାଳୀନ SMS ପଠାନ୍ତୁ (ଇଣ୍ଟରନେଟ୍ ବିନା)",
    copySmsBtn: "SMS କୋଡ୍ କପି କରନ୍ତୁ",
    copiedLabel: "କପି ହେଲା!",
    decodeTestBtn: "108 ଗେଟୱେ ଡିକୋଡ୍ ଟେଷ୍ଟ",
    bytesLabel: "ପ୍ୟାକେଟ୍ ଆକାର",
    checksumLabel: "CRC-16 ଚେକସମ୍",
    speechLang: "or-IN",
  },
  te: {
    badge: "PRANA-108 ఫీల్డ్ యాప్",
    title: "క్రాష్ గార్డ్ & అత్యవసర SOS",
    subtitle: "ప్రశాంతంగా ఉండండి. మీకు చట్టపరమైన రక్షణ ఉంది. సులభ దశలను అనుసరించండి.",
    corridorTag: "NH-65 / NH-44 / ORR హైదరాబాద్ కారిడార్",
    tabs: {
      guard: "సహాయం",
      triage: "ట్రయాజ్",
      offline: "ఆఫ్‌లైన్",
      status: "108 స్థితి",
    },
    simCrashBtn: "హైవే ప్రమాద డెమో (8.4G)",
    simPotholeBtn: "గుంత ఫిల్టర్ పరీక్ష",
    simDeadZoneBtn: "2G డెడ్-జోన్ డెమో",
    cancelWindowTitle: "ప్రమాదం గుర్తించబడింది — 108 పంపబడుతోంది",
    cancelBtn: "తప్పుడు అలారం — SOS రద్దు చేయండి",
    countdownSpeech: "ప్రమాదం గుర్తించబడింది, 10 సెకన్లలో 108 అంబులెన్స్ పంపబడుతోంది",
    dispatchLockedTitle: "108 అంబులెన్స్ డిస్పాచ్ సక్రియంగా ఉంది",
    potholeRejectedTitle: "లోతైన గుంత తిరస్కరించబడింది — ప్రమాదం కాదు",
    potholeRejectedSub:
      "నిలువు కుదుపు ఫిల్టర్ చేయబడింది. తప్పుడు అంబులెన్స్ అలర్ట్ పంపబడలేదు.",
    legalHeadline: "మీకు రక్షణ ఉంది: సెక్షన్ 134A గుడ్ సమారిటన్ & రాహ్-వీర్",
    legalLawRef: "మోటార్ వాహనాల చట్టం సెక్షన్ 134A • రాహ్-వీర్ ₹25,000",
    legalBody:
      "పోలీసు వేధింపులు లేదా ఆసుపత్రి బిల్లు బాధ్యత ఉండదు. మీ పేరు చెప్పడం లేదా డబ్బు చెల్లించడం అవసరం లేదు.",
    pmRahatTitle: "PM-RAHAT ₹1.5L క్యాష్‌లెస్ కవర్",
    pmRahatBody:
      "నమోదిత ట్రామా ఆసుపత్రుల్లో ₹1,50,000 వరకు నగదు రహిత అత్యవసర చికిత్స.",
    triageTitle: "15-సెకన్ల ప్రాథమిక పరీక్ష",
    triageSubtitle: "తక్షణ వాయిస్ సూచనల కోసం క్రింది 4 అంశాలను ఎంచుకోండి.",
    qAvpu: "గాయపడిన వ్యక్తి స్పృహలో ఉన్నారా?",
    avpuLabels: {
      A: { short: "స్పృహలో", desc: "కళ్ళు తెరిచి మాట్లాడుతున్నారు" },
      V: { short: "పిలుపుకు", desc: "పిలిస్తే స్పందిస్తున్నారు" },
      P: { short: "నొప్పికి", desc: "తాకినప్పుడే కదులుతున్నారు" },
      U: { short: "అపస్మారక", desc: "ఎలాంటి స్పందన లేదు" },
    },
    qAirway: "గాయపడిన వ్యక్తి శ్వాస సరిగ్గా ఉందా?",
    qBleeding: "తీవ్రమైన రక్తస్రావం ఉందా?",
    qHelmet: "హెల్మెట్ ఇంకా తలపై ఉందా?",
    yes: "అవును",
    no: "కాదు",
    submitTriageBtn: "ట్రయాజ్ పంపండి (108 ER)",
    voiceReadBtn: "సూచనలు బిగ్గరగా వినండి",
    voiceStopBtn: "వాయిస్ ఆపండి",
    offlineCardTitle: "ఆఫ్‌లైన్ <160-బైట్ SMS / QR SOS",
    offlineCardSub: "ఇంటర్నెట్ లేని గ్రామీణ ప్రాంతాల కోసం CRC-16 చెక్‌సమ్ గల 31-బైట్ SOS ప్యాకెట్.",
    sendSmsBtn: "అత్యవసర SMS పంపండి (నెట్ లేకుండా)",
    copySmsBtn: "SMS కోడ్ కాపీ చేయండి",
    copiedLabel: "కాపీ అయింది!",
    decodeTestBtn: "108 గేట్‌వే డీకోడ్ పరీక్ష",
    bytesLabel: "ప్యాకెట్ పరిమాణం",
    checksumLabel: "CRC-16 చెక్‌సమ్",
    speechLang: "te-IN",
  },
};

export function buildLocalFallbackGuidance(params: {
  avpu: AVPUState;
  airwayOk: boolean;
  heavyBleeding: boolean;
  helmetOn: boolean;
  lang: LanguageCode;
}): { steps: TriageStepOut[]; summaryVoice: string } {
  const { avpu, airwayOk, heavyBleeding, helmetOn, lang } = params;
  const steps: TriageStepOut[] = [];
  let order = 1;

  if (lang === "hi") {
    steps.push({
      order: order++,
      title: "1. दृश्य सुरक्षित करें (Danger)",
      instruction:
        "ख़तरे के निशान/हैज़र्ड लाइट चालू करें। घायल को सड़क से तभी हटाएँ जब आग या ट्रैफिक का सीधा खतरा हो।",
      critical_warning: null,
      voice_text: "पहले अपनी और घायल की सुरक्षा जांचें, हैज़र्ड लाइट जलाएँ।",
    });
    if (helmetOn) {
      steps.push({
        order: order++,
        title: `${order - 1}. हेलमेट न उतारें (Spinal Lock)`,
        instruction:
          "गर्दन और सिर को सीधा व स्थिर रखें। जब तक सांस न रुके, हेलमेट न उतारें।",
        critical_warning: "हेलमेट खींचने से रीढ़ की हड्डी को गंभीर नुकसान हो सकता है।",
        voice_text: "हेलमेट न उतारें, सिर और गर्दन को स्थिर रखें।",
      });
    }
    if (!airwayOk || avpu === "U") {
      steps.push({
        order: order++,
        title: `${order - 1}. श्वास मार्ग जांचें (Airway)`,
        instruction:
          "गर्दन को बिना मोड़े जबड़े को हल्का ऊपर उठाएँ (Jaw Thrust)। मुंह से कोई अवरोध साफ करें।",
        critical_warning: "मुंह में पानी या कोई तरल पदार्थ बिल्कुल न दें।",
        voice_text: "जबड़ा हल्का ऊपर रखें, पानी बिल्कुल न पिलाएँ।",
      });
    }
    if (heavyBleeding) {
      steps.push({
        order: order++,
        title: `${order - 1}. तेज़ रक्तस्राव रोकें (Direct Pressure)`,
        instruction:
          "साफ कपड़े या पट्टी से घाव पर लगातार सीधा दबाव बनाए रखें। भरा कपड़ा हटाएँ नहीं, ऊपर से दूसरा रखें।",
        critical_warning: "घाव में फंसी कोई वस्तु बाहर न निकालें।",
        voice_text: "साफ कपड़े से घाव को कसकर दबाए रखें।",
      });
    }
    steps.push({
      order: order++,
      title: `${order - 1}. 108 एम्बुलेंस की प्रतीक्षा करें`,
      instruction:
        "घायल को गर्म रखें और बात करते रहें। 108 एम्बुलेंस ट्रॉमा-सक्षम अस्पताल की ओर रवाना है।",
      critical_warning: null,
      voice_text: "108 एम्बुलेंस रास्ते में है, घायल के पास बने रहें।",
    });
    return {
      steps,
      summaryVoice: steps.map((s) => s.voice_text).join(" "),
    };
  }

  if (lang === "or") {
    steps.push({
      order: order++,
      title: "1. ସ୍ଥାନ ସୁରକ୍ଷିତ କରନ୍ତୁ (Danger)",
      instruction:
        "ଗାଡ଼ିର ହାଜାର୍ଡ ଲାଇଟ୍ ଅନ୍ କରନ୍ତୁ । ନିଆଁ କିମ୍ବା ଟ୍ରାଫିକ୍ ବିପଦ ନଥିଲେ ଆହତଙ୍କୁ ଘୁଞ୍ଚାନ୍ତୁ ନାହିଁ ।",
      critical_warning: null,
      voice_text: "ପ୍ରଥମେ ସୁରକ୍ଷା ଯାଞ୍ଚ କରନ୍ତୁ ଏବଂ ହାଜାର୍ଡ ଲାଇଟ୍ ଅନ୍ କରନ୍ତୁ ।",
    });
    if (helmetOn) {
      steps.push({
        order: order++,
        title: `${order - 1}. ହେଲମେଟ୍ କାଢ଼ନ୍ତୁ ନାହିଁ (Spinal Lock)`,
        instruction:
          "ମୁଣ୍ଡ ଓ ବେକକୁ ସ୍ଥିର ରଖନ୍ତୁ । ନିଶ୍ୱାସ ଅଟକି ନଥିଲେ ହେଲମେଟ୍ କାଢ଼ନ୍ତୁ ନାହିଁ ।",
        critical_warning: "ହେଲମେଟ୍ ଟାଣିଲେ ମେରୁଦଣ୍ଡରେ ଗୁରୁତର ଆଘାତ ହୋଇପାରେ ।",
        voice_text: "ହେଲମେଟ୍ କାଢ଼ନ୍ତୁ ନାହିଁ, ମୁଣ୍ଡ ଓ ବେକ ସ୍ଥିର ରଖନ୍ତୁ ।",
      });
    }
    if (!airwayOk || avpu === "U") {
      steps.push({
        order: order++,
        title: `${order - 1}. ଶ୍ୱାସନଳୀ ଯାଞ୍ଚ କରନ୍ତୁ (Airway)`,
        instruction:
          "ବେକ ନ ମୋଡ଼ି ଧୀରେ ହନୁକୁ ଉପରକୁ ଟେକନ୍ତୁ । ପାଟିରେ କିଛି ଅଟକିଥିଲେ ସଫା କରନ୍ତୁ ।",
        critical_warning: "ଆହତଙ୍କୁ ପାଣି କିମ୍ବା ଖାଦ୍ୟ ଦିଅନ୍ତୁ ନାହିଁ ।",
        voice_text: "ଆହତଙ୍କୁ ପାଣି ଦିଅନ୍ତୁ ନାହିଁ, ନିଶ୍ୱାସ ଯାଞ୍ଚ କରନ୍ତୁ ।",
      });
    }
    if (heavyBleeding) {
      steps.push({
        order: order++,
        title: `${order - 1}. ରକ୍ତସ୍ରାବ ବନ୍ଦ କରନ୍ତୁ (Direct Pressure)`,
        instruction:
          "ସଫା କପଡ଼ାରେ କ୍ଷତ ସ୍ଥାନକୁ ଜୋରରେ ଚାପି ଧରନ୍ତୁ । ପ୍ରଥମ କପଡ଼ା କାଢ଼ନ୍ତୁ ନାହିଁ ।",
        critical_warning: "କ୍ଷତ ଭିତରେ ଫସିଥିବା ବସ୍ତୁ ଟାଣନ୍ତୁ ନାହିଁ ।",
        voice_text: "ସଫା କପଡ଼ାରେ କ୍ଷତକୁ ଚାପି ଧରନ୍ତୁ ।",
      });
    }
    steps.push({
      order: order++,
      title: `${order - 1}. 108 ଆମ୍ବୁଲାନ୍ସ ଅପେକ୍ଷା କରନ୍ତୁ`,
      instruction:
        "ଆହତଙ୍କ ସହ କଥା ହୁଅନ୍ତୁ ଏବଂ ଶରୀର ଉଷୁମ ରଖନ୍ତୁ । 108 ଆମ୍ବୁଲାନ୍ସ ଆସୁଛି ।",
      critical_warning: null,
      voice_text: "108 ଆମ୍ବୁଲାନ୍ସ ଆସୁଛି, ଆହତଙ୍କ ପାଖରେ ରୁହନ୍ତୁ ।",
    });
    return {
      steps,
      summaryVoice: steps.map((s) => s.voice_text).join(" "),
    };
  }

  if (lang === "te") {
    steps.push({
      order: order++,
      title: "1. పరిసరాలను సురక్షితం చేయండి (Danger)",
      instruction:
        "వాహన హజార్డ్ లైట్లు వేయండి. మంట లేదా ట్రాఫిక్ ప్రమాదం ఉంటే తప్ప గాయపడిన వారిని కదల్చవద్దు.",
      critical_warning: null,
      voice_text: "ముందుగా హజార్డ్ లైట్లు వేసి పరిసరాలను సురక్షితం చేయండి.",
    });
    if (helmetOn) {
      steps.push({
        order: order++,
        title: `${order - 1}. హెల్మెట్ తొలగించవద్దు (Spinal Lock)`,
        instruction:
          "తల మరియు మెడను స్థిరంగా పట్టుకోండి. శ్వాస పూర్తిగా ఆగితే తప్ప హెల్మెట్ తీయవద్దు.",
        critical_warning: "హెల్మెట్ లాగడం వల్ల వెన్నెముకకు తీవ్ర గాయం కావచ్చు.",
        voice_text: "హెల్మెట్ తీయవద్దు. తల మరియు మెడను స్థిరంగా ఉంచండి.",
      });
    }
    if (!airwayOk || avpu === "U") {
      steps.push({
        order: order++,
        title: `${order - 1}. శ్వాస మార్గం చూడండి (Airway)`,
        instruction:
          "మెడ వంచకుండా దవడను మెల్లగా ముందుకు లేపండి. నోటిలో ఏవైనా అడ్డంకులు ఉంటే తీసివేయండి.",
        critical_warning: "అపస్మారక స్థితిలో ఉన్నవారికి నీరు అస్సలు ఇవ్వవద్దు.",
        voice_text: "నోటిలో నీరు పోయవద్దు, శ్వాస మార్గం తెరిచి ఉంచండి.",
      });
    }
    if (heavyBleeding) {
      steps.push({
        order: order++,
        title: `${order - 1}. రక్తస్రావం ఆపండి (Direct Pressure)`,
        instruction:
          "శుభ్రమైన గుడ్డతో గాయంపై గట్టిగా నొక్కి పట్టుకోండి. రక్తంతో తడిసిన గుడ్డ తీయకుండా పైనే మరొకటి పెట్టండి.",
        critical_warning: "గాయంలో ఇరుక్కున్న వస్తువును బయటకు లాగవద్దు.",
        voice_text: "శుభ్రమైన గుడ్డతో గాయంపై గట్టిగా నొక్కి పట్టుకోండి.",
      });
    }
    steps.push({
      order: order++,
      title: `${order - 1}. 108 అంబులెన్స్ కోసం వేచి ఉండండి`,
      instruction:
        "గాయపడిన వారితో మాట్లాడుతుండండి. 108 అంబులెన్స్ ట్రామా ఆసుపత్రికి వస్తోంది.",
      critical_warning: null,
      voice_text: "108 అంబులెన్స్ వస్తోంది, గాయపడిన వారి పక్కనే ఉండండి.",
    });
    return {
      steps,
      summaryVoice: steps.map((s) => s.voice_text).join(" "),
    };
  }

  steps.push({
    order: order++,
    title: "1. Secure the Scene (Danger)",
    instruction:
      "Turn on vehicle hazard lights and stand clear of fast highway lanes. Move the victim ONLY if there is fire or oncoming traffic.",
    critical_warning: null,
    voice_text: "Turn on hazard lights and secure the scene before touching the victim.",
  });
  if (helmetOn) {
    steps.push({
      order: order++,
      title: `${order - 1}. Do NOT Remove Helmet (Spinal Lock)`,
      instruction:
        "Support the head and neck in neutral alignment with both hands. Leave the helmet on unless breathing is completely blocked.",
      critical_warning: "Pulling off a helmet can worsen a cervical spine fracture.",
      voice_text: "Do not remove the helmet. Hold the head and neck completely still.",
    });
  }
  if (!airwayOk || avpu === "U") {
    steps.push({
      order: order++,
      title: `${order - 1}. Open Airway Safely (Jaw Thrust)`,
      instruction:
        "Gently lift the jaw forward without tilting the neck. Clear visible debris from the mouth.",
      critical_warning: "NEVER pour water or liquids into an unresponsive victim's mouth.",
      voice_text: "Keep the airway open gently. Never give water to the victim.",
    });
  }
  if (heavyBleeding) {
    steps.push({
      order: order++,
      title: `${order - 1}. Stop Bleeding (Direct Pressure)`,
      instruction:
        "Press a clean cloth or sterile pad firmly and continuously directly on the wound. Add layers on top if soaked.",
      critical_warning: "Do not remove embedded objects; press around them.",
      voice_text: "Apply firm direct pressure with a clean cloth to stop bleeding.",
    });
  }
  steps.push({
    order: order++,
    title: `${order - 1}. Monitor Until 108 Arrives`,
    instruction:
      "Keep the victim warm, talk calmly, and stay on scene. 108 ALS ambulance is routing to a CT & Trauma-ready hospital.",
    critical_warning: null,
    voice_text: "108 ambulance is en route to a trauma-ready hospital. Stay with the victim.",
  });

  return {
    steps,
    summaryVoice: steps.map((s) => s.voice_text).join(" "),
  };
}
