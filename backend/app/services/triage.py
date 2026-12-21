"""
Deterministic Bystander DR-ABC / AVPU Clinical Triage, Legal Shield & Cashless Engine.

Strictly deterministic state machine (zero generative hallucination) audited against
DR-ABC trauma first-aid protocols (FirstAidQA / Baddoub / NLie2-TRIAGE):
  - Never advises removing a motorcycle helmet unless airway is compromised.
  - Never advises giving water/food to an injured or unconscious victim.
  - Provides localized step-by-step + speech-ready guidance in English (en), Hindi (hi), and Odia (or).
  - Attaches Section 134A Good Samaritan / MoRTH Rah-Veer (Rs 25,000) Legal Shield,
    PM-RAHAT Rs 1,50,000 cashless eligibility, and MoRTH e-DAR + MIST ER pre-arrival handoff.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Optional

from app.db.models import Hospital, Incident
from app.schemas.contracts import (
    AVPUState,
    BloodGroup,
    EDARStubOut,
    LanguageCode,
    PMRahatEligibilityOut,
    RahVeerShieldOut,
    Severity,
    TriageGuidanceOut,
    TriageStepOut,
)


def compute_triage_severity_and_state(
    avpu: AVPUState,
    airway_ok: bool,
    heavy_bleeding: bool,
    helmet_on: bool,
    base_severity: Severity = Severity.MODERATE,
) -> tuple[Severity, str]:
    """Deterministic clinical severity & state string from DR-ABC / AVPU checks."""
    if not airway_ok or avpu in (AVPUState.P, AVPUState.U) or heavy_bleeding:
        sev = Severity.CRITICAL
    elif avpu == AVPUState.V or base_severity == Severity.CRITICAL:
        sev = Severity.URGENT if base_severity != Severity.CRITICAL else Severity.CRITICAL
    else:
        sev = Severity.MODERATE if base_severity == Severity.MODERATE else base_severity

    tags = [f"AVPU:{avpu.value}"]
    if not airway_ok:
        tags.append("AIRWAY_AT_RISK")
    if heavy_bleeding:
        tags.append("HEAVY_BLEEDING")
    if helmet_on:
        tags.append("HELMET_SPINAL_LOCK")
    return sev, "|".join(tags)


def _rah_veer_shield(lang: LanguageCode) -> RahVeerShieldOut:
    if lang == LanguageCode.HI:
        return RahVeerShieldOut(
            law_reference="मोटर वाहन अधिनियम धारा 134A (Good Samaritan) + MoRTH राह-वीर योजना",
            scheme_name="PM राह-वीर गुड समैरिटन सुरक्षा",
            reward_inr=25000,
            headline="आप कानून द्वारा पूरी तरह सुरक्षित हैं — न पुलिस पूछताछ, न अस्पताल भुगतान।",
            protections=[
                "धारा 134A: मदद करने वाले नागरिक पर कोई दीवानी या आपराधिक दायित्व नहीं।",
                "अस्पताल आपसे पंजीकरण, जमा राशि या बिल नहीं मांग सकता।",
                "राह-वीर योजना: गंभीर दुर्घटना पीड़ित को गोल्डन आवर में अस्पताल पहुँचाने पर ₹25,000 सम्मान राशि।",
                "आप बिना नाम या पहचान बताए भी मदद कर सकते हैं।",
            ],
        )
    if lang == LanguageCode.OR:
        return RahVeerShieldOut(
            law_reference="ମୋଟର ଯାନ ଆଇନ ଧାରା 134A (Good Samaritan) + MoRTH ରାହ-ବୀର ଯୋଜନା",
            scheme_name="PM ରାହ-ବୀର ଗୁଡ୍ ସାମାରିଟାନ୍ ସୁରକ୍ଷା",
            reward_inr=25000,
            headline="ଆପଣ ଆଇନ ଦ୍ୱାରା ସମ୍ପୂର୍ଣ୍ଣ ସୁରକ୍ଷିତ — ପୋଲିସ୍ ଅଟକ ନାହିଁ, ଡାକ୍ତରଖାନା ଦେୟ ନାହିଁ।",
            protections=[
                "ଧାରା 134A: ସହାୟତାକାରୀ ନାଗରିକଙ୍କ ବିରୁଦ୍ଧରେ କୌଣସି ଆଇନଗତ କାର୍ଯ୍ୟାନୁଷ୍ଠାନ ହେବ ନାହିଁ।",
                "ଡାକ୍ତରଖାନା ଆପଣଙ୍କଠାରୁ କୌଣସି ଫି ବା ଜମା ଟଙ୍କା ମାଗିପାରିବ ନାହିଁ।",
                "ରାହ-ବୀର ଯୋଜନା: ଗୋଲ୍ଡେନ୍ ଆୱାରରେ ଗୁରୁତର ଆହତଙ୍କୁ ପହଞ୍ଚାଇଲେ ₹25,000 ପୁରସ୍କାର।",
                "ଆପଣ ନିଜ ପରିଚୟ ଗୋପନ ରଖି ମଧ୍ୟ ସହାୟତା କରିପାରିବେ।",
            ],
        )
    if lang == LanguageCode.TE:
        return RahVeerShieldOut(
            law_reference="మోటార్ వాహనాల చట్టం సెక్షన్ 134A (Good Samaritan) + MoRTH రాహ్-వీర్ పథకం",
            scheme_name="PM రాహ్-వీర్ గుడ్ సమారిటన్ రక్షణ",
            reward_inr=25000,
            headline="మీకు చట్టపరమైన పూర్తి రక్షణ ఉంది — పోలీసు విచారణ లేదు, ఆసుపత్రి బిల్లు లేదు.",
            protections=[
                "సెక్షన్ 134A: ప్రమాద బాధితులకు సాయం చేసే వారికి ఎలాంటి చట్టపరమైన బాధ్యత లేదు.",
                "ఆసుపత్రి మీ నుండి రిజిస్ట్రేషన్ లేదా ముందస్తు డబ్బులు అడగకూడదు.",
                "రాహ్-వీర్ పథకం: గోల్డెన్ అవర్‌లో తీవ్ర గాయపడిన వారిని ఆసుపత్రికి చేరిస్తే ₹25,000 బహుమతి.",
                "మీ పేరు లేదా వివరాలు చెప్పకుండానే సాయం చేయవచ్చు.",
            ],
        )
    return RahVeerShieldOut(
        law_reference="Motor Vehicles Act Section 134A (Good Samaritan) + MoRTH Rah-Veer",
        scheme_name="Rah-Veer Good Samaritan Legal Shield",
        reward_inr=25000,
        headline="You are legally protected — zero police detention, zero hospital payment.",
        protections=[
            "Section 134A MV Act: No civil or criminal liability for helping a road crash victim.",
            "Zero detention & optional anonymity: Police cannot force you to stay as a witness.",
            "Hospitals cannot demand advance payment or registration fees from a bystander.",
            "MoRTH Rah-Veer Scheme: ₹25,000 Good Samaritan reward for golden-hour rescue.",
        ],
    )


def _pm_rahat_eligibility(
    lang: LanguageCode,
    hospital_empanelled: bool,
) -> PMRahatEligibilityOut:
    if lang == LanguageCode.HI:
        note = (
            "PM-RAHAT के तहत 108 द्वारा सूचीबद्ध अस्पताल में ₹1,50,000 तक कैशलेस गोल्डन-आवर उपचार मान्य।"
            if hospital_empanelled
            else "PM-RAHAT कैशलेस स्थिरता पात्र; चयनित केंद्र के साथ आपातकालीन समन्वय सक्रिय।"
        )
        return PMRahatEligibilityOut(
            eligible=True,
            scheme_name="PM-RAHAT कैशलेस ट्रॉमा कवर",
            cashless_cap_inr=150000,
            golden_hour_window_hours=24,
            hospital_empanelled=hospital_empanelled,
            note=note,
        )
    if lang == LanguageCode.OR:
        note = (
            "PM-RAHAT ଅଧୀନରେ ₹1,50,000 ପର୍ଯ୍ୟନ୍ତ ନଗଦ-ବିହୀନ ଗୋଲ୍ଡେନ୍-ଆୱାର ଚିକିତ୍ସା ସୁବିଧା ଉପଲବ୍ଧ।"
            if hospital_empanelled
            else "PM-RAHAT ନଗଦ-ବିହୀନ ଜରୁରୀ ଚିକିତ୍ସା ଯୋଗ୍ୟ; ଡାକ୍ତରଖାନା ସହ ସମନ୍ୱୟ ସକ୍ରିୟ।"
        )
        return PMRahatEligibilityOut(
            eligible=True,
            scheme_name="PM-RAHAT ନଗଦ-ବିହୀନ ଟ୍ରମା ସହାୟତା",
            cashless_cap_inr=150000,
            golden_hour_window_hours=24,
            hospital_empanelled=hospital_empanelled,
            note=note,
        )
    if lang == LanguageCode.TE:
        note = (
            "PM-RAHAT కింద 108 ద్వారా ఎంప్యానెల్ ఆసుపత్రిలో ₹1,50,000 వరకు నగదు రహిత గోల్డెన్-అవర్ చికిత్స అందుబాటులో ఉంది."
            if hospital_empanelled
            else "PM-RAHAT ₹1,50,000 నగదు రహిత అత్యవసర చికిత్సకు అర్హులు; ఎంప్యానెల్ కేంద్రాలతో సమన్వయం చురుకుగా ఉంది."
        )
        return PMRahatEligibilityOut(
            eligible=True,
            scheme_name="PM-RAHAT నగదు రహిత ట్రామా కవర్",
            cashless_cap_inr=150000,
            golden_hour_window_hours=24,
            hospital_empanelled=hospital_empanelled,
            note=note,
        )
    note = (
        "Cashless trauma stabilization up to ₹1,50,000 active at matched PM-RAHAT empanelled facility."
        if hospital_empanelled
        else "Victim eligible for PM-RAHAT ₹1,50,000 cashless emergency stabilization; routing prioritizes empanelled centers."
    )
    return PMRahatEligibilityOut(
        eligible=True,
        scheme_name="PM-RAHAT Cashless Road Accident Scheme",
        cashless_cap_inr=150000,
        golden_hour_window_hours=24,
        hospital_empanelled=hospital_empanelled,
        note=note,
    )


def _build_localized_steps(
    avpu: AVPUState,
    airway_ok: bool,
    heavy_bleeding: bool,
    helmet_on: bool,
    lang: LanguageCode,
) -> list[TriageStepOut]:
    steps: list[TriageStepOut] = []
    order = 1

    # Step 1: Scene Safety (D - Danger)
    if lang == LanguageCode.HI:
        steps.append(
            TriageStepOut(
                order=order,
                title="1. सुरक्षित घेरा बनाएं (Danger Check)",
                instruction="अपने वाहन की हैज़र्ड लाइट चालू करें और ट्रैफ़िक को 20 मीटर पहले संकेत दें। घायल व्यक्ति को अनावश्यक न हिलाएं।",
                critical_warning="हाईवे पर चलती गाड़ियों से दूर खड़े होकर मदद करें।",
                voice_text="सबसे पहले हैज़र्ड लाइट चालू करें और ट्रैफ़िक को रोकें। घायल को अनावश्यक न हिलाएं।",
            )
        )
    elif lang == LanguageCode.OR:
        steps.append(
            TriageStepOut(
                order=order,
                title="1. ସୁରକ୍ଷିତ ପରିବେଶ କରନ୍ତୁ (Danger Check)",
                instruction="ଗାଡ଼ିର ହାଜାର୍ଡ ଲାଇଟ୍ ଜଳାନ୍ତୁ ଏବଂ ୨୦ ମିଟର ଆଗରୁ ଟ୍ରାଫିକ୍ ସତର୍କ କରନ୍ତୁ। ଆହତଙ୍କୁ ଅନାବଶ୍ୟକ ଭାବେ ଘୁଞ୍ଚାନ୍ତୁ ନାହିଁ।",
                critical_warning="ରାଜପଥରେ ଆସୁଥିବା ଗାଡ଼ି ପ୍ରତି ସତର୍କ ରୁହନ୍ତୁ।",
                voice_text="ପ୍ରଥମେ ହାଜାର୍ଡ ଲାଇଟ୍ ଜଳାନ୍ତୁ ଏବଂ ଟ୍ରାଫିକ୍ ସତର୍କ କରନ୍ତୁ। ଆହତଙ୍କୁ ଅନାବଶ୍ୟକ ଘୁଞ୍ଚାନ୍ତୁ ନାହିଁ।",
            )
        )
    elif lang == LanguageCode.TE:
        steps.append(
            TriageStepOut(
                order=order,
                title="1. ప్రమాద స్థలాన్ని సురక్షితం చేయండి (Danger Check)",
                instruction="మీ వాహనం హాజర్డ్ లైట్లు ఆన్ చేసి 20 మీటర్ల ముందు నుండి ట్రాఫిక్‌ను అప్రమత్తం చేయండి. మంటలు లేనట్లయితే బాధితుడిని అనవసరంగా కదపకండి.",
                critical_warning="హైవేపై వేగంగా వచ్చే వాహనాల పట్ల జాగ్రత్త వహించండి.",
                voice_text="ముందుగా హాజర్డ్ లైట్లు ఆన్ చేసి ట్రాఫిక్‌ను అప్రమత్తం చేయండి. బాధితుడిని అనవసరంగా కదపకండి.",
            )
        )
    else:
        steps.append(
            TriageStepOut(
                order=order,
                title="1. Secure Scene & Spinal Safety",
                instruction="Turn on hazard lights, place a warning triangle or signal oncoming NH-16 traffic 20m back. Keep the injured person still unless fire or fuel leak threatens.",
                critical_warning="Never drag or sit the victim upright; assume neck/spinal injury.",
                voice_text="Secure the road with hazard lights. Keep the victim still and do not sit them up.",
            )
        )
    order += 1

    # Step 2: Helmet / Cervical Spine Guardrail
    if helmet_on:
        if lang == LanguageCode.HI:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="2. हेलमेट न उतारें (गर्दन की सुरक्षा)",
                    instruction="यदि व्यक्ति सांस ले रहा है तो हेलमेट बिल्कुल न उतारें। केवल सांस लेने के लिए वाइज़र ऊपर करें और दोनों हाथों से सिर-गर्दन स्थिर रखें।",
                    critical_warning="चेतावनी: हेलमेट उतारने से रीढ़ की हड्डी को स्थायी नुकसान हो सकता है।",
                    voice_text="सावधान! यदि सांस चल रही है तो हेलमेट न उतारें, केवल वाइज़र खोलें।",
                )
            )
        elif lang == LanguageCode.OR:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="2. ହେଲମେଟ୍ କାଢ଼ନ୍ତୁ ନାହିଁ (ମେରୁଦଣ୍ଡ ସୁରକ୍ଷା)",
                    instruction="ଆହତ ଶ୍ୱାସ ନେଉଥିଲେ ହେଲମେଟ୍ ଆଦୌ କାଢ଼ନ୍ତୁ ନାହିଁ। କେବଳ ଭାଇଜର୍ ଖୋଲନ୍ତୁ ଏବଂ ଦୁଇ ହାତରେ ମୁଣ୍ଡ ଓ ବେକକୁ ସ୍ଥିର ରଖନ୍ତୁ।",
                    critical_warning="ସତର୍କତା: ହେଲମେଟ୍ କାଢ଼ିଲେ ବେକ ଓ ମେରୁଦଣ୍ଡରେ ଗୁରୁତର ଆଘାତ ହୋଇପାରେ।",
                    voice_text="ସତର୍କ! ଆହତ ଶ୍ୱାସ ନେଉଥିଲେ ହେଲମେଟ୍ କାଢ଼ନ୍ତୁ ନାହିଁ, କେବଳ ଭାଇଜର୍ ଖୋଲନ୍ତୁ।",
                )
            )
        elif lang == LanguageCode.TE:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="2. హెల్మెట్ తీయవద్దు (వెన్నెముక రక్షణ)",
                    instruction="బాధితుడు శ్వాస తీసుకుంటుంటే హెల్మెట్ అస్సలు తీయకండి. గాలి కోసం వైజర్ మాత్రమే తెరిచి, రెండు చేతులతో తల-మెడను స్థిరంగా పట్టుకోండి.",
                    critical_warning="హెచ్చరిక: హెల్మెట్ లాగితే మెడ లేదా వెన్నెముకకు తీవ్ర గాయం కావచ్చు.",
                    voice_text="జాగ్రత్త! శ్వాస తీసుకుంటుంటే హెల్మెట్ తీయకండి, వైజర్ మాత్రమే తెరవండి.",
                )
            )
        else:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="2. Do NOT Remove Helmet (C-Spine Lock)",
                    instruction="Leave the helmet ON if the victim is breathing. Open the visor for airflow and gently hold both sides of the helmet to keep the neck aligned.",
                    critical_warning="CRITICAL: Do NOT pull off the helmet unless airway is blocked and breathing stops.",
                    voice_text="Do not remove the helmet. Open the visor and hold the head steady to protect the neck.",
                )
            )
        order += 1

    # Step 3: Airway & Breathing (A & B)
    if not airway_ok or avpu in (AVPUState.P, AVPUState.U):
        if lang == LanguageCode.HI:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="3. श्वास मार्ग खोलें (Airway & Breathing)",
                    instruction="मुंह में खून या उल्टी दिखे तो बिना गर्दन मोड़े साफ करें। गर्दन बिना झटका दिए जबड़ा हल्का ऊपर उठाएं (Jaw-Thrust) और 10 सेकंड सांस जांचें।",
                    critical_warning="पीड़ित को पानी या कोई भी तरल पदार्थ बिल्कुल न पिलाएं।",
                    voice_text="मुंह साफ करें, जबड़ा हल्का ऊपर उठाकर सांस जांचें। पानी बिल्कुल न पिलाएं।",
                )
            )
        elif lang == LanguageCode.OR:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="3. ଶ୍ୱାସପଥ ଖୋଲନ୍ତୁ (Airway & Breathing)",
                    instruction="ମୁହଁରେ ରକ୍ତ ବା ବାନ୍ତି ଥିଲେ ବେକ ନ ବୁଲାଇ ସଫା କରନ୍ତୁ। ବେକକୁ ନ ହଲାଇ ହନୁକୁ ହାଲୁକା ଉପରକୁ ଟେକି ୧୦ ସେକେଣ୍ଡ ଶ୍ୱାସ ପରୀକ୍ଷା କରନ୍ତୁ।",
                    critical_warning="ଆହତଙ୍କୁ ପାଣି କିମ୍ବା ଅନ୍ୟ କିଛି ପିଇବାକୁ ଆଦୌ ଦିଅନ୍ତୁ ନାହିଁ।",
                    voice_text="ମୁହଁ ସଫା କରନ୍ତୁ ଏବଂ ଶ୍ୱାସ ପରୀକ୍ଷା କରନ୍ତୁ। ପାଣି ଆଦୌ ଦିଅନ୍ତୁ ନାହିଁ।",
                )
            )
        elif lang == LanguageCode.TE:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="3. శ్వాస మార్గాన్ని తెరవండి (Airway & Breathing)",
                    instruction="నోటిలో రక్తం లేదా అడ్డంకి ఉంటే మెడ తిప్పకుండా శుభ్రం చేయండి. దవడను నెమ్మదిగా పైకి ఎత్తి (Jaw-Thrust) 10 సెకన్లు శ్వాస చూడండి.",
                    critical_warning="బాధితుడికి నీరు లేదా ఏ ఇతర ద్రవం అస్సలు తాగించకండి.",
                    voice_text="నోరు శుభ్రం చేసి శ్వాస చూడండి. బాధితుడికి నీరు అస్సలు ఇవ్వకండి.",
                )
            )
        else:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="3. Open Airway (Jaw-Thrust) & Check Breathing",
                    instruction="Check chest rise for 10 seconds. If airway is blocked by blood/debris, sweep visibly without twisting the neck and perform a gentle jaw-thrust.",
                    critical_warning="NEVER give water or food to an unconscious or trauma victim.",
                    voice_text="Check breathing for 10 seconds. Clear the mouth gently if needed, and never give water.",
                )
            )
    else:
        if lang == LanguageCode.HI:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="3. श्वास व होश की निगरानी (AVPU)",
                    instruction="पीड़ित से शांत स्वर में नाम पूछें और गहरी सांस लेने को कहें। यदि सांस तेज़ या मुश्किल लगे तो तुरंत 108 ऑपरेटर को बताएं।",
                    critical_warning="पीड़ित को पानी न पिलाएं — सर्जरी में एनेस्थीसिया का जोखिम बढ़ता है।",
                    voice_text="पीड़ित से बात करते रहें और सांस पर ध्यान दें। पानी न पिलाएं।",
                )
            )
        elif lang == LanguageCode.OR:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="3. ଶ୍ୱାସ ଓ ଚେତନା ପରୀକ୍ଷା (AVPU)",
                    instruction="ଆହତଙ୍କ ସହ ଧୀରେ କଥା ହୁଅନ୍ତୁ ଏବଂ ଶ୍ୱାସକ୍ରିୟା ଲକ୍ଷ୍ୟ କରନ୍ତୁ। ଶ୍ୱାସକଷ୍ଟ ହେଲେ ତୁରନ୍ତ ୧୦୮କୁ ଜଣାନ୍ତୁ।",
                    critical_warning="ଆହତଙ୍କୁ ପାଣି ପିଇବାକୁ ଦିଅନ୍ତୁ ନାହିଁ।",
                    voice_text="ଆହତଙ୍କ ସହ କଥା ହୁଅନ୍ତୁ ଏବଂ ଶ୍ୱାସକ୍ରିୟା ଲକ୍ଷ୍ୟ କରନ୍ତୁ। ପାଣି ଦିଅନ୍ତୁ ନାହିଁ।",
                )
            )
        elif lang == LanguageCode.TE:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="3. శ్వాస & స్పృహ గమనించండి (AVPU)",
                    instruction="బాధితుడితో నెమ్మదిగా మాట్లాడుతుండండి మరియు 108 అంబులెన్స్ వచ్చే వరకు శ్వాసను గమనిస్తూ ఉండండి.",
                    critical_warning="ట్రామా ER పరీక్షకు ముందు నీరు లేదా ఆహారం ఇవ్వకండి.",
                    voice_text="బాధితుడితో నెమ్మదిగా మాట్లాడుతూ శ్వాసను గమనించండి. నీరు ఇవ్వకండి.",
                )
            )
        else:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="3. Monitor Airway & Consciousness (AVPU)",
                    instruction="Speak calmly to keep the victim responsive and watch chest rise continuously until the 108 ALS ambulance arrives.",
                    critical_warning="Do NOT give water or food prior to trauma ER evaluation.",
                    voice_text="Keep speaking calmly to the victim and monitor breathing. Do not give water.",
                )
            )
    order += 1

    # Step 4: Circulation / Bleeding Control (C)
    if heavy_bleeding:
        if lang == LanguageCode.HI:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="4. रक्तस्राव रोकें — सीधा दबाव (Direct Pressure)",
                    instruction="साफ कपड़े या रूमाल से घाव पर 5-10 मिनट लगातार मजबूत दबाव बनाएं। कपड़ा भीग जाए तो उसे हटाएं नहीं, ऊपर दूसरा कपड़ा रखें।",
                    critical_warning="घाव में फंसी कोई वस्तु (कांच/धातु) बाहर न निकालें।",
                    voice_text="साफ कपड़े से घाव पर लगातार सीधा दबाव बनाएं। भीगा कपड़ा न हटाएं।",
                )
            )
        elif lang == LanguageCode.OR:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="4. ରକ୍ତସ୍ରାବ ବନ୍ଦ କରନ୍ତୁ (Direct Pressure)",
                    instruction="ସଫା କପଡ଼ା କିମ୍ବା ଗଜ୍ ନେଇ କ୍ଷତ ସ୍ଥାନରେ ୫-୧୦ ମିନିଟ୍ ସିଧାସଳଖ ଦୃଢ଼ ଚାପ ଦିଅନ୍ତୁ। କପଡ଼ା ଭିଜିଗଲେ ତାକୁ ନ କାଢ଼ି ଉପରେ ଆଉ ଏକ କପଡ଼ା ରଖନ୍ତୁ।",
                    critical_warning="କ୍ଷତ ଭିତରେ ପଶିଥିବା କାଚ ବା ଧାତୁକୁ ଟାଣି ବାହାର କରନ୍ତୁ ନାହିଁ।",
                    voice_text="ସଫା କପଡ଼ା ଦ୍ୱାରା କ୍ଷତ ସ୍ଥାନରେ ସିଧା ଚାପ ଦିଅନ୍ତୁ।",
                )
            )
        elif lang == LanguageCode.TE:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="4. అధిక రక్తస్రావాన్ని ఆపండి (Direct Pressure)",
                    instruction="శుభ్రమైన గుడ్డతో గాయంపై 5–10 నిమిషాలు గట్టిగా నొక్కి పట్టుకోండి. గుడ్డ తడిసిపోతే తీయకుండా పైన మరో గుడ్డ వేయండి.",
                    critical_warning="గాయంలో చిక్కుకున్న గాజు లేదా లోహాన్ని బయటకు లాగకండి.",
                    voice_text="శుభ్రమైన గుడ్డతో గాయంపై గట్టిగా నొక్కి పట్టుకోండి.",
                )
            )
        else:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="4. Stop Heavy Bleeding (Direct Pressure)",
                    instruction="Press a clean cloth or gauze firmly and continuously onto the bleeding site for 5–10 minutes. If blood soaks through, layer fresh cloth on top without lifting the first layer.",
                    critical_warning="Do NOT pull out any embedded glass or metal object; apply pressure around it.",
                    voice_text="Apply firm direct pressure on the bleeding wound with a clean cloth. Do not remove soaked layers.",
                )
            )
    else:
        if lang == LanguageCode.HI:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="4. शरीर की गर्मी बनाए रखें (Shock Prevention)",
                    instruction="पीड़ित को ठंड से बचाने के लिए हल्की चादर या जैकेट से ढकें और एम्बुलेंस आने तक पास रहें।",
                    critical_warning=None,
                    voice_text="पीड़ित को गर्म रखें और 108 एम्बुलेंस के आने तक पास रहें।",
                )
            )
        elif lang == LanguageCode.OR:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="4. ଶରୀରର ତାପମାତ୍ରା ରକ୍ଷା କରନ୍ତୁ",
                    instruction="ଆହତଙ୍କୁ ଥଣ୍ଡାରୁ ରକ୍ଷା କରିବା ପାଇଁ ହାଲୁକା କପଡ଼ାରେ ଘୋଡ଼ାନ୍ତୁ ଏବଂ ୧୦୮ ଆମ୍ବୁଲାନ୍ସ ଆସିବା ପର୍ଯ୍ୟନ୍ତ ପାଖରେ ରୁହନ୍ତୁ।",
                    critical_warning=None,
                    voice_text="ଆହତଙ୍କୁ ଘୋଡ଼ାଇ ରଖନ୍ତୁ ଏବଂ ଆମ୍ବୁଲାନ୍ସ ଆସିବା ପର୍ଯ୍ୟନ୍ତ ପାଖରେ ରୁହନ୍ତୁ।",
                )
            )
        elif lang == LanguageCode.TE:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="4. శరీర వెచ్చదనం కాపాడి 108 వచ్చే వరకు ఉండండి",
                    instruction="బాధితుడిని చల్లదనం నుండి కాపాడటానికి జాకెట్ లేదా గుడ్డ కప్పి, 108 సిబ్బంది వచ్చే వరకు అక్కడే ఉండండి.",
                    critical_warning=None,
                    voice_text="బాధితుడిని వెచ్చగా ఉంచి 108 అంబులెన్స్ వచ్చే వరకు అక్కడే ఉండండి.",
                )
            )
        else:
            steps.append(
                TriageStepOut(
                    order=order,
                    title="4. Prevent Hypothermia & Stay Until 108 Arrives",
                    instruction="Check for hidden bleeding, keep the victim warm with a jacket/cloth, and stay on scene to hand over MIST status to the 108 crew.",
                    critical_warning=None,
                    voice_text="Check for hidden bleeding, keep the victim warm, and wait with them for the 108 ambulance.",
                )
            )

    return steps


def build_triage_guidance(
    incident: Incident,
    avpu: AVPUState,
    airway_ok: bool,
    heavy_bleeding: bool,
    helmet_on: bool,
    lang: LanguageCode,
    hospital: Optional[Hospital] = None,
) -> TriageGuidanceOut:
    """Build complete localized TriageGuidanceOut + Rah-Veer + PM-RAHAT + e-DAR/MIST handoff."""
    base_sev = Severity(incident.severity)
    computed_sev, triage_state = compute_triage_severity_and_state(
        avpu=avpu,
        airway_ok=airway_ok,
        heavy_bleeding=heavy_bleeding,
        helmet_on=helmet_on,
        base_severity=base_sev,
    )

    steps = _build_localized_steps(
        avpu=avpu,
        airway_ok=airway_ok,
        heavy_bleeding=heavy_bleeding,
        helmet_on=helmet_on,
        lang=lang,
    )
    summary_voice_text = " ".join(s.voice_text for s in steps)

    empanelled = bool(hospital.pm_rahat_empanelled) if hospital is not None else True

    injuries_parts = []
    if helmet_on:
        injuries_parts.append("Suspected C-spine / head impact risk (helmet retained)")
    if heavy_bleeding:
        injuries_parts.append("Active external hemorrhage")
    if not airway_ok:
        injuries_parts.append("Airway compromise")
    if not injuries_parts:
        injuries_parts.append("Blunt road trauma pending ER secondary survey")

    treatment_parts = ["Bystander scene-safety & spinal immobilization"]
    if helmet_on:
        treatment_parts.append("Helmet kept on (C-spine protected)")
    if heavy_bleeding:
        treatment_parts.append("Direct wound pressure applied")
    if not airway_ok:
        treatment_parts.append("Jaw-thrust airway check initiated")

    # v3 Pre-Op Red Flags, Blood Group & ABHA Pre-Fill
    raw_bg = str(getattr(incident, "blood_group", BloodGroup.UNKNOWN.value) or BloodGroup.UNKNOWN.value)
    try:
        blood_group = BloodGroup(raw_bg)
    except ValueError:
        blood_group = BloodGroup.UNKNOWN

    raw_flags_json = getattr(incident, "pre_op_red_flags_json", None)
    if raw_flags_json:
        try:
            pre_op_red_flags = [str(f) for f in json.loads(raw_flags_json)]
        except Exception:
            pre_op_red_flags = []
    else:
        pre_op_red_flags = [str(f) for f in (getattr(incident, "pre_op_red_flags", None) or [])]

    abha_id: Optional[str] = getattr(incident, "abha_id", None) or None
    medical_summary: Optional[str] = getattr(incident, "medical_summary", None) or None
    victim_count = int(getattr(incident, "victim_count", 1) or 1)
    pre_auth_status = "PRE_FILLED_ABHA_PM_RAHAT" if abha_id else "PM_RAHAT_ELIGIBLE"

    if pre_op_red_flags:
        injuries_parts.append(f"PRE-OP RED FLAG: {', '.join(pre_op_red_flags)}")
    if blood_group != BloodGroup.UNKNOWN:
        injuries_parts.append(f"Blood Group: {blood_group.value}")

    mist_s_parts = [
        f"AVPU={avpu.value}",
        f"Airway={'Patent' if airway_ok else 'At Risk'}",
        f"Bleeding={'Heavy' if heavy_bleeding else 'Controlled'}",
    ]
    if pre_op_red_flags:
        mist_s_parts.append(f"PRE-OP RED FLAG: {', '.join(pre_op_red_flags)}")
    if medical_summary:
        mist_s_parts.append(medical_summary)

    victim_note = f" | {victim_count} victims" if victim_count >= 2 else ""

    inc_corridor = getattr(incident, "corridor", "odisha-nh16") or "odisha-nh16"
    state_code = "TS" if inc_corridor == "hyderabad-nh65" else "OD"
    hwy_label = "Hyderabad NH-65/ORR" if inc_corridor == "hyderabad-nh65" else "NH-16"

    edar_stub = EDARStubOut(
        edar_ref_id=f"EDAR-{state_code}-{incident.id[-8:].upper()}",
        incident_id=incident.id,
        timestamp_utc=datetime.now(timezone.utc),
        coordinates={"lat": round(incident.lat, 6), "lng": round(incident.lng, 6)},
        mechanism=incident.mechanism,
        severity=computed_sev,
        mist_m=f"{incident.mechanism.replace('_', ' ').title()} on {hwy_label} corridor (crash_p={incident.crash_probability:.2f}{victim_note})",
        mist_i="; ".join(injuries_parts),
        mist_s=", ".join(mist_s_parts),
        mist_t="; ".join(treatment_parts),
        matched_hospital_name=incident.matched_hospital_name,
        eta_minutes=incident.recommended_eta_minutes,
        abha_id=abha_id,
        blood_group=blood_group,
        pre_op_red_flags=pre_op_red_flags,
        pre_auth_status=pre_auth_status,
    )

    return TriageGuidanceOut(
        incident_id=incident.id,
        avpu=avpu,
        airway_ok=airway_ok,
        heavy_bleeding=heavy_bleeding,
        helmet_on=helmet_on,
        lang=lang,
        computed_severity=computed_sev,
        triage_state=triage_state,
        steps=steps,
        summary_voice_text=summary_voice_text,
        rah_veer_shield=_rah_veer_shield(lang),
        pm_rahat_eligible=_pm_rahat_eligibility(lang, hospital_empanelled=empanelled),
        edar_stub=edar_stub,
    )
