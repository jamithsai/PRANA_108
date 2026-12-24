import type { AVPUState, LanguageCode, TriageStepOut } from "./types";

export interface ResponderStrings {
  badge: string;
  title: string;
  subtitle: string;
  corridorTag: string;
  sensorTitle: string;
  liveSensorsBtn: string;
  liveSensorsActive: string;
  simCrashBtn: string;
  simPotholeBtn: string;
  simDeadZoneBtn: string;
  deadZoneToggle: string;
  deadZoneSub: string;
  cancelWindowTitle: string;
  cancelBtn: string;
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
  copySmsBtn: string;
  copiedLabel: string;
  decodeTestBtn: string;
  bytesLabel: string;
  checksumLabel: string;
  speechLang: string;
}

export const RESPONDER_I18N: Record<LanguageCode, ResponderStrings> = {
  en: {
    badge: "PRANA-108 FIELD PWA",
    title: "Bystander Emergency Guide",
    subtitle: "Stay calm. You are legally protected. Follow step-by-step checks.",
    corridorTag: "NH-16 Khordha–Bhubaneswar–Cuttack",
    sensorTitle: "1. Crash Sensor & Scenario Trigger",
    liveSensorsBtn: "Enable Live Phone IMU + Mic",
    liveSensorsActive: "Live Sensors Armed (Move/Tap Device)",
    simCrashBtn: "Simulate Highway Crash (8.4G)",
    simPotholeBtn: "Simulate Deep Pothole (Test Filter)",
    simDeadZoneBtn: "Simulate Rural Dead-Zone",
    deadZoneToggle: "Rural 2G Dead-Zone Mode",
    deadZoneSub: "No mobile data? Generates <160-byte SMS/QR SOS payload",
    cancelWindowTitle: "Crash Detected — Dispatching 108 in",
    cancelBtn: "FALSE ALARM — CANCEL SOS",
    dispatchLockedTitle: "108 DISPATCH LOCKED & ACTIVE",
    potholeRejectedTitle: "Deep Pothole Rejected — Not a Crash",
    potholeRejectedSub:
      "Vertical Z-axis impulse + low-freq suspension thump filtered out. Zero false dispatch.",
    legalHeadline: "You Are Protected: Section 134A Good Samaritan & Rah-Veer",
    legalLawRef: "Motor Vehicles Act Sec. 134A • MoRTH Rah-Veer ₹25,000",
    legalBody:
      "No police harassment, no forced detention, no hospital billing liability. You do NOT have to reveal your name or pay anything.",
    pmRahatTitle: "PM-RAHAT Cashless Golden-Hour Cover",
    pmRahatBody:
      "Up to ₹1,50,000 cashless trauma stabilization at empanelled hospitals along NH-16.",
    triageTitle: "2. 15-Second DR-ABC / AVPU Check",
    triageSubtitle: "Tap the 4 quick checks below for tailored voice instructions.",
    qAvpu: "Is the victim awake or responding?",
    avpuLabels: {
      A: { short: "A — Awake", desc: "Eyes open, speaking" },
      V: { short: "V — Voice", desc: "Responds when called" },
      P: { short: "P — Pain", desc: "Moves only to touch/pain" },
      U: { short: "U — Unresponsive", desc: "No response at all" },
    },
    qAirway: "Is the victim breathing normally?",
    qBleeding: "Is there heavy bleeding?",
    qHelmet: "Wearing a helmet or suspected neck/spine injury?",
    yes: "YES",
    no: "NO",
    submitTriageBtn: "Update Live Triage & Notify 108 ER",
    voiceReadBtn: "Read Instructions Aloud",
    voiceStopBtn: "Stop Voice",
    offlineCardTitle: "Offline <160-Byte SMS / QR SOS Payload",
    offlineCardSub:
      "Compact binary telemetry + CRC-16 checksum for zero-internet dead zones.",
    copySmsBtn: "Copy SMS Payload",
    copiedLabel: "Copied!",
    decodeTestBtn: "Simulate 108 Gateway Decode",
    bytesLabel: "Payload Size",
    checksumLabel: "CRC-16 Checksum",
    speechLang: "en-IN",
  },
  hi: {
    badge: "प्रण-108 फ़ील्ड सहायता",
    title: "राहगीर आपातकालीन मार्गदर्शक",
    subtitle: "शांत रहें। आप कानूनन सुरक्षित हैं। नीचे दिए गए सरल चरण अपनाएँ।",
    corridorTag: "NH-16 खुर्दा–भुवनेश्वर–कटक कॉरिडोर",
    sensorTitle: "1. दुर्घटना सेंसर और डेमो ट्रिगर",
    liveSensorsBtn: "फ़ोन IMU + माइक सेंसर चालू करें",
    liveSensorsActive: "लाइव सेंसर सक्रिय",
    simCrashBtn: "हाईवे दुर्घटना सिमुलेट करें (8.4G)",
    simPotholeBtn: "गहरा गड्ढा टेस्ट (फ़िल्टर जांच)",
    simDeadZoneBtn: "ग्रामीण नो-नेटवर्क डेमो",
    deadZoneToggle: "ग्रामीण 2G / ऑफ़लाइन मोड",
    deadZoneSub: "इंटरनेट नहीं? 160 बाइट से कम का SMS/QR SOS पैकेट बनाएँ",
    cancelWindowTitle: "दुर्घटना दर्ज — 108 एम्बुलेंस लॉक होने में",
    cancelBtn: "गलत अलार्म — SOS रद्द करें",
    dispatchLockedTitle: "108 एम्बुलेंस डिस्पैच लॉक और सक्रिय",
    potholeRejectedTitle: "गहरा गड्ढा खारिज — यह दुर्घटना नहीं है",
    potholeRejectedSub:
      "वर्टिकल झटका और कम-फ़्रीक्वेंसी धमाका फ़िल्टर किया गया। कोई झूठा अलार्म नहीं।",
    legalHeadline: "आप सुरक्षित हैं: धारा 134A गुड समैरिटन व राह-वीर सुरक्षा",
    legalLawRef: "मोटर वाहन अधिनियम धारा 134A • राह-वीर ₹25,000",
    legalBody:
      "पुलिस पूछताछ या अस्पताल बिल का कोई दबाव नहीं। आपको नाम बताना या कोई पैसा देना अनिवार्य नहीं है।",
    pmRahatTitle: "PM-RAHAT कैशलेस गोल्डन-आवर कवर",
    pmRahatBody:
      "सूचीबद्ध ट्रॉमा अस्पतालों में ₹1,50,000 तक कैशलेस आपातकालीन उपचार।",
    triageTitle: "2. 15-सेकंड DR-ABC / AVPU जांच",
    triageSubtitle: "तुरंत बोलकर निर्देश सुनने के लिए नीचे के 4 विकल्प चुनें।",
    qAvpu: "क्या घायल व्यक्ति होश में है या जवाब दे रहा है?",
    avpuLabels: {
      A: { short: "A — पूरी तरह होश", desc: "आँखें खुली, बोल रहा है" },
      V: { short: "V — आवाज़ पर जवाब", desc: "बुलाने पर हिलता/बोलता है" },
      P: { short: "P — दर्द पर प्रतिक्रिया", desc: "केवल छूने पर हरकत" },
      U: { short: "U — बेहोश", desc: "कोई प्रतिक्रिया नहीं" },
    },
    qAirway: "क्या घायल सामान्य रूप से सांस ले रहा है?",
    qBleeding: "क्या बहुत तेज़ खून बह रहा है?",
    qHelmet: "क्या हेलमेट पहना है या रीढ़/गर्दन में चोट का शक है?",
    yes: "हाँ",
    no: "नहीं",
    submitTriageBtn: "लाइव ट्रायेज अपडेट करें (108 ER को भेजें)",
    voiceReadBtn: "निर्देश ज़ोर से सुनें",
    voiceStopBtn: "आवाज़ रोकें",
    offlineCardTitle: "ऑफ़लाइन <160-बाइट SMS / QR SOS पैकेट",
    offlineCardSub: "बिना इंटरनेट क्षेत्र के लिए CRC-16 चेकसम वाला संक्षिप्त SOS डेटा।",
    copySmsBtn: "SMS कोड कॉपी करें",
    copiedLabel: "कॉपी हो गया!",
    decodeTestBtn: "108 गेटवे डिकोड टेस्ट करें",
    bytesLabel: "पैकेट आकार",
    checksumLabel: "CRC-16 चेकसम",
    speechLang: "hi-IN",
  },
  or: {
    badge: "PRANA-108 ଫିଲ୍ଡ ସହାୟତା",
    title: "ଆକସ୍ମିକ ଦୁର୍ଘଟଣା ସହାୟକ",
    subtitle: "ଶାନ୍ତ ରୁହନ୍ତୁ । ଆପଣ ଆଇନତଃ ସୁରକ୍ଷିତ । ନିମ୍ନୋକ୍ତ ପଦକ୍ଷେପ ଅନୁସରଣ କରନ୍ତୁ ।",
    corridorTag: "NH-16 ଖୋର୍ଦ୍ଧା–ଭୁବନେଶ୍ୱର–କଟକ କରିଡର",
    sensorTitle: "1. ଦୁର୍ଘଟଣା ସେନ୍ସର ଏବଂ ଡେମୋ ଟ୍ରିଗର",
    liveSensorsBtn: "ଫୋନ୍ IMU + ମାଇକ୍ ସେନ୍ସର ଅନ୍ କରନ୍ତୁ",
    liveSensorsActive: "ଲାଇଭ୍ ସେନ୍ସର ସକ୍ରିୟ",
    simCrashBtn: "ହାଇୱେ ଦୁର୍ଘଟଣା ସିମୁଲେଟ୍ (8.4G)",
    simPotholeBtn: "ଗଭୀର ଖାଲ ଟେଷ୍ଟ (ଫିଲ୍ଟର ଯାଞ୍ଚ)",
    simDeadZoneBtn: "ଗ୍ରାମୀଣ ନୋ-ନେଟୱାର୍କ ଡେମୋ",
    deadZoneToggle: "ଗ୍ରାମୀଣ 2G / ଅଫଲାଇନ୍ ମୋଡ୍",
    deadZoneSub: "ଇଣ୍ଟରନେଟ୍ ନାହିଁ କି? <160-ବାଇଟ୍ SMS/QR SOS ପ୍ୟାକେଟ୍ ତିଆରି କରନ୍ତୁ",
    cancelWindowTitle: "ଦୁର୍ଘଟଣା ଚିହ୍ନଟ — 108 ଆମ୍ବୁଲାନ୍ସ ଲକ୍ ହେବାକୁ",
    cancelBtn: "ଭୁଲ୍ ଆଲାର୍ମ — SOS ବାତିଲ୍ କରନ୍ତୁ",
    dispatchLockedTitle: "108 ଆମ୍ବୁଲାନ୍ସ ଡିସପ୍ୟାଚ୍ ସକ୍ରିୟ",
    potholeRejectedTitle: "ଗଭୀର ଖାଲ ପ୍ରତ୍ୟାଖ୍ୟାନ — ଏହା ଦୁର୍ଘଟଣା ନୁହେଁ",
    potholeRejectedSub:
      "ଭର୍ଟିକାଲ୍ ଝଟକା ଫିଲ୍ଟର ହୋଇଛି । କୌଣସି ଭୁଲ୍ ଆଲାର୍ମ ପଠାଯାଇନାହିଁ ।",
    legalHeadline: "ଆପଣ ସୁରକ୍ଷିତ: ଧାରା 134A ଗୁଡ୍ ସମାରିଟାନ୍ ଓ ରାହ-ବୀର ସୁରକ୍ଷା",
    legalLawRef: "ମୋଟର ଯାନ ଆଇନ ଧାରା 134A • ରାହ-ବୀର ₹25,000",
    legalBody:
      "ପୋଲିସ ହଇରାଣ କିମ୍ବା ଡାକ୍ତରଖାନା ବିଲ୍ ଦାୟିତ୍ୱ ନାହିଁ । ଆପଣଙ୍କୁ ନିଜ ନାମ କହିବାକୁ କିମ୍ବା ଟଙ୍କା ଦେବାକୁ ପଡ଼ିବ ନାହିଁ ।",
    pmRahatTitle: "PM-RAHAT କ୍ୟାସଲେସ୍ ଗୋଲ୍ଡେନ୍-ଆୱାର୍ ସୁରକ୍ଷା",
    pmRahatBody:
      "ତାଲିକାଭୁକ୍ତ ଟ୍ରମା ହସ୍ପିଟାଲରେ ₹1,50,000 ପର୍ଯ୍ୟନ୍ତ ନଗଦବିହୀନ ଚିକିତ୍ସା ।",
    triageTitle: "2. 15-ସେକେଣ୍ଡ DR-ABC / AVPU ଯାଞ୍ଚ",
    triageSubtitle: "ତୁରନ୍ତ ଭଏସ୍ ନିର୍ଦ୍ଦେଶ ଶୁଣିବା ପାଇଁ 4ଟି ବିକଳ୍ପ ବାଛନ୍ତୁ ।",
    qAvpu: "ଆହତ ବ୍ୟକ୍ତି ସଚେତନ ଅଛନ୍ତି କି?",
    avpuLabels: {
      A: { short: "A — ସଚେତନ", desc: "ଆଖି ଖୋଲା, କଥା କହୁଛନ୍ତି" },
      V: { short: "V — ଡାକରେ ପ୍ରତିକ୍ରିୟା", desc: "ଡାକିଲେ ହଲୁଛନ୍ତି" },
    P: { short: "P — ଯନ୍ତ୍ରଣାରେ ପ୍ରତିକ୍ରିୟା", desc: "କେବଳ ଛୁଇଁଲେ ହଲୁଛନ୍ତି" },
      U: { short: "U — ଅଚେତ", desc: "କୌଣସି ପ୍ରତିକ୍ରିୟା ନାହିଁ" },
    },
    qAirway: "ଆହତ ସ୍ୱାଭାବିକ ଭାବରେ ନିଶ୍ୱାସ ନେଉଛନ୍ତି କି?",
    qBleeding: "ଅତ୍ୟଧିକ ରକ୍ତସ୍ରାବ ହେଉଛି କି?",
    qHelmet: "ହେଲମେଟ୍ ପିନ୍ଧିଛନ୍ତି କିମ୍ବା ବେକ/ମେରୁଦଣ୍ଡ ଆଘାତ ସନ୍ଦେହ?",
    yes: "ହଁ",
    no: "ନା",
    submitTriageBtn: "ଲାଇଭ୍ ଟ୍ରାୟେଜ୍ ଅପଡେଟ୍ କରନ୍ତୁ (108 ER)",
    voiceReadBtn: "ନିର୍ଦ୍ଦେଶ ଶୁଣନ୍ତୁ",
    voiceStopBtn: "ଭଏସ୍ ବନ୍ଦ କରନ୍ତୁ",
    offlineCardTitle: "ଅଫଲାଇନ୍ <160-ବାଇଟ୍ SMS / QR SOS ପ୍ୟାକେଟ୍",
    offlineCardSub: "ବିନା ନେଟୱାର୍କ ଅଞ୍ଚଳ ପାଇଁ CRC-16 ଚେକସମ୍ ସହିତ SOS ଡାଟା ।",
    copySmsBtn: "SMS କୋଡ୍ କପି କରନ୍ତୁ",
    copiedLabel: "କପି ହେଲା!",
    decodeTestBtn: "108 ଗେଟୱେ ଡିକୋଡ୍ ଟେଷ୍ଟ",
    bytesLabel: "ପ୍ୟାକେଟ୍ ଆକାର",
    checksumLabel: "CRC-16 ଚେକସମ୍",
    speechLang: "or-IN",
  },
  te: {
    badge: "ప్రాణ-108 ఫీల్డ్ PWA",
    title: "బాటసారుల అత్యవసర సహాయ మార్గదర్శి",
    subtitle: "ప్రశాంతంగా ఉండండి. మీకు చట్టపరమైన రక్షణ ఉంది. కింది దశలను పాటించండి.",
    corridorTag: "NH-65 / NH-44 / ORR హైదరాబాద్",
    sensorTitle: "1. ప్రమాద సెన్సార్ & డెమో ట్రిగ్గర్",
    liveSensorsBtn: "లైవ్ ఫోన్ IMU + మైక్ ఆన్ చేయండి",
    liveSensorsActive: "లైవ్ సెన్సార్లు సిద్ధంగా ఉన్నాయి",
    simCrashBtn: "హైవే ప్రమాదాన్ని సిమ్యులేట్ చేయండి (8.4G)",
    simPotholeBtn: "లోతైన గుంత టెస్ట్ (ఫిల్టర్ పరీక్ష)",
    simDeadZoneBtn: "గ్రామీణ నో-నెట్‌వర్క్ డెమో",
    deadZoneToggle: "గ్రామీణ 2G / ఆఫ్‌లైన్ మోడ్",
    deadZoneSub: "ఇంటర్నెట్ లేదా? <160-బైట్ SMS/QR SOS ప్యాకెట్ తయారు చేస్తుంది",
    cancelWindowTitle: "ప్రమాదం గుర్తించబడింది — 108 లాక్ అవ్వడానికి",
    cancelBtn: "తప్పుడు అలారం — SOS రద్దు చేయండి",
    dispatchLockedTitle: "108 అంబులెన్స్ డిస్పాచ్ చురుకుగా ఉంది",
    potholeRejectedTitle: "గుంత తిరస్కరించబడింది — ఇది ప్రమాదం కాదు",
    potholeRejectedSub:
      "నిలువు ఝట్కా ఫిల్టర్ చేయబడింది. తప్పుడు అలారం పంపబడలేదు.",
    legalHeadline: "మీకు రక్షణ ఉంది: సెక్షన్ 134A గుడ్ సమారిటన్ & రాహ్-వీర్",
    legalLawRef: "మోటార్ వాహనాల చట్టం సెక్షన్ 134A • రాహ్-వీర్ ₹25,000",
    legalBody:
      "పోలీసు వేధింపులు లేదా ఆసుపత్రి బిల్లు బాధ్యత లేదు. మీరు పేరు చెప్పాల్సిన అవసరం లేదు.",
    pmRahatTitle: "PM-RAHAT నగదు రహిత గోల్డెన్-అవర్ కవర్",
    pmRahatBody:
      "ఎంప్యానెల్ ట్రామా ఆసుపత్రులలో ₹1,50,000 వరకు నగదు రహిత చికిత్స.",
    triageTitle: "2. 15-సెకన్ల DR-ABC / AVPU పరీక్ష",
    triageSubtitle: "వాయిస్ సూచనల కోసం కింది 4 సులభమైన ప్రశ్నలకు సమాధానం ఇవ్వండి.",
    qAvpu: "బాధితుడు స్పృహలో ఉన్నారా?",
    avpuLabels: {
      A: { short: "A — స్పృహలో ఉన్నారు", desc: "కళ్ళు తెరిచి మాట్లాడుతున్నారు" },
      V: { short: "V — పిలిస్తే స్పందన", desc: "పిలిచినప్పుడు కదులుతారు" },
      P: { short: "P — నొప్పికి స్పందన", desc: "తాకితే మాత్రమే కదులుతారు" },
      U: { short: "U — అపస్మారక స్థితి", desc: "ఎలాంటి స్పందన లేదు" },
    },
    qAirway: "బాధితుడు సాధారణంగా శ్వాస తీసుకుంటున్నారా?",
    qBleeding: "అధిక రక్తస్రావం ఉందా?",
    qHelmet: "హెల్మెట్ ఉందా లేదా మెడ/వెన్నెముక గాయం అనుమానమా?",
    yes: "అవును",
    no: "కాదు",
    submitTriageBtn: "లైవ్ ట్రయాజ్ అప్‌డేట్ చేయండి (108 ER)",
    voiceReadBtn: "సూచనలు బిగ్గరగా చదవండి",
    voiceStopBtn: "వాయిస్ ఆపండి",
    offlineCardTitle: "ఆఫ్‌లైన్ <160-బైట్ SMS / QR SOS ప్యాకెట్",
    offlineCardSub: "నెట్‌వర్క్ లేని ప్రాంతాలకు CRC-16 చెక్‌సమ్‌తో SOS డేటా.",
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
        title: "2. हेलमेट न उतारें (Spinal Lock)",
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
        title: "2. ହେଲମେଟ୍ କାଢ଼ନ୍ତୁ ନାହିଁ (Spinal Lock)",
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
      title: "1. ప్రమాద స్థలాన్ని సురక్షితం చేయండి (Danger)",
      instruction:
        "హాజర్డ్ లైట్లు ఆన్ చేయండి. మంటలు లేదా ట్రాఫిక్ ప్రమాదం లేకపోతే బాధితుడిని కదపకండి.",
      critical_warning: null,
      voice_text: "ముందుగా హాజర్డ్ లైట్లు ఆన్ చేసి స్థలాన్ని సురక్షితం చేయండి.",
    });
    if (helmetOn) {
      steps.push({
        order: order++,
        title: "2. హెల్మెట్ తీయవద్దు (Spinal Lock)",
        instruction:
          "తల, మెడను రెండు చేతులతో స్థిరంగా పట్టుకోండి. శ్వాస ఆగిపోకపోతే హెల్మెట్ తీయకండి.",
        critical_warning: "హెల్మెట్ లాగితే మెడ వెన్నెముకకు తీవ్ర గాయం కావచ్చు.",
        voice_text: "హెల్మెట్ తీయకండి. తల, మెడను స్థిరంగా పట్టుకోండి.",
      });
    }
    if (!airwayOk || avpu === "U") {
      steps.push({
        order: order++,
        title: `${order - 1}. శ్వాస మార్గాన్ని తెరవండి (Airway)`,
        instruction:
          "మెడ తిప్పకుండా దవడను మెల్లగా పైకి ఎత్తండి. నోటిలో అడ్డంకి ఉంటే శుభ్రం చేయండి.",
        critical_warning: "బాధితుడికి నీరు లేదా ఏ ద్రవం ఇవ్వకండి.",
        voice_text: "నీరు అస్సలు ఇవ్వకండి. శ్వాసను గమనించండి.",
      });
    }
    if (heavyBleeding) {
      steps.push({
        order: order++,
        title: `${order - 1}. రక్తస్రావాన్ని ఆపండి (Direct Pressure)`,
        instruction:
          "శుభ్రమైన గుడ్డతో గాయంపై గట్టిగా నొక్కి పట్టుకోండి. మొదటి గుడ్డను తీయకండి.",
        critical_warning: "గాయంలో ఉన్న వస్తువును బయటకు లాగకండి.",
        voice_text: "శుభ్రమైన గుడ్డతో గాయంపై గట్టిగా నొక్కి పట్టుకోండి.",
      });
    }
    steps.push({
      order: order++,
      title: `${order - 1}. 108 అంబులెన్స్ వచ్చే వరకు ఉండండి`,
      instruction:
        "బాధితుడిని వెచ్చగా ఉంచి నెమ్మదిగా మాట్లాడండి. 108 అంబులెన్స్ ట్రామా ఆసుపత్రికి వెళ్తోంది.",
      critical_warning: null,
      voice_text: "108 అంబులెన్స్ దారిలో ఉంది. బాధితుడి వద్దే ఉండండి.",
    });
    return {
      steps,
      summaryVoice: steps.map((s) => s.voice_text).join(" "),
    };
  }

  // English default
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
