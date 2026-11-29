// Interface text for the child-facing screens, in the five languages Saathi
// listens in. "hi" is Hinglish in Roman script (how these children chat).
// Saathi's own spoken lines come from the tutor engine (offline lessons are in
// Hinglish; AI lessons follow the chosen language).
import type { Lang } from '@/lib/engine/types';
import { LANGUAGES } from '@/lib/lang/registry';

export interface UiStrings {
  skip: string;
  home: string;
  stars: (n: number) => string;
  language: string;
  keys: string;
  tapMic: string;
  hintIdle: string;
  hintListening: string;
  hintThinking: string;
  hintSpeaking: string;
  hintShy: string;
  micStart: string;
  micStop: string;
  micThinking: string;
  micInterrupt: string;
  youSaid: string;
  choose: string;
  question: (n: number, total: number) => string;
  repeat: string;
  slower: string;
  typeInstead: string;
  typeLabel: string;
  typeNoVoice: string;
  typeNoPermission: string;
  typeNoNetwork: string;
  typePlaceholder: string;
  send: string;
  demo: string;
  demoRunning: string;
  demoStop: string;
  parents: string;
  network: string;
  lessons: string;
  listening: string;
  voice: string;
  offlineLessons: string;
  browser: string;
  offlineHinglish: string;
  keyRejected: string;
  voiceFallback: string;
  listenFallback: string;
  micHelp: string;
  noMic: string;
  // visuals
  fractionCaption: (n: number, parts: number) => string;
  percentCaption: (n: number) => string;
  width: string;
  height: string;
  shareEqual: (per: number) => string;
  shareLeft: (left: number) => string;
  shareAsk: (total: number) => string;
  shareKids: string;
  leftOver: string;
  numberLine: string;
  flowTap: string;
  slideFar: string;
  slideSome: string;
  slideStop: string;
  surface: string;
  drawing: string;
  diagramTitle: (idea: string) => string;
}

const hi: UiStrings = {
  skip: 'Lesson par jao',
  home: 'Saathi home',
  stars: (n) => `${n} star mile`,
  language: 'Bolne ki bhasha',
  keys: 'Keys aur providers',
  tapMic: 'Mic dabao, aur Saathi se baat karo.',
  hintIdle: 'Mic dabao aur bolo',
  hintListening: 'Sun raha hoon… bolo',
  hintThinking: 'Soch raha hoon…',
  hintSpeaking: 'Saathi bol raha hai…',
  hintShy: 'Koi baat nahi, aaram se bolo…',
  micStart: 'Bolna shuru karo',
  micStop: 'Bolna band karo',
  micThinking: 'Saathi soch raha hai',
  micInterrupt: 'Saathi ko roko aur bolo',
  youSaid: 'Tumne kaha: ',
  choose: 'Chuno',
  question: (n, t) => `Sawal ${n} / ${t}`,
  repeat: 'Phir se bolo',
  slower: 'Dheere bolo',
  typeInstead: 'Likh kar poocho',
  typeLabel: 'Bol nahi pa rahe? Yahan likho:',
  typeNoVoice: 'Is browser mein bol kar poochna nahi chalta. Chrome mein kholo, ya yahan likho:',
  typeNoPermission: 'Mic ki permission nahi mili. Browser mein mic allow karo, ya yahan likho:',
  typeNoNetwork: 'Internet nahi mil raha, isliye awaaz pehchaan nahi pa raha. Yahan likh kar poocho:',
  typePlaceholder: 'fraction kya hota hai…',
  send: 'Bhejo',
  demo: 'Demo dekho',
  demoRunning: 'Demo chal raha hai…',
  demoStop: 'Demo roko',
  parents: 'Parents aur teachers',
  network: 'Network thoda kamzor hai. Ek second ruko, phir mic dabao.',
  lessons: 'Lessons',
  listening: 'Sunna',
  voice: 'Awaaz',
  offlineLessons: 'offline lessons',
  browser: 'browser',
  offlineHinglish: 'Offline lessons Hinglish mein hain.',
  keyRejected: 'Key nahi chali. Browser ya offline lessons se chal raha hai. Keys aur providers mein key check karo.',
  voiceFallback: 'Server ki awaaz abhi nahi chal rahi. Browser ki awaaz use ho rahi hai.',
  listenFallback: 'Server se sunna abhi nahi chal raha. Browser se sun raha hoon.',
  micHelp: 'Mic ki permission nahi mili. Phone par koi bubble ya popup khula ho (chat head, screen filter, recorder) toh band karo. Phir address bar ke lock 🔒 par tap karke Microphone ko Allow karo, aur mic dobara dabao.',
  noMic: 'Is phone mein mic nahi mila. Yahan likh kar poocho.',
  fractionCaption: (n, p) => `${p} mein se ${n} tukde. Tukdon ko dabao.`,
  percentCaption: (n) => `100 mein se ${n}. Slider khiskao:`,
  width: 'Lambai',
  height: 'Chaudai',
  shareEqual: (per) => `Barabar! Har ek ko ${per}`,
  shareLeft: (left) => `Barabar nahi, ${left} bacha`,
  shareAsk: (t) => `${t} cheezein kitne bachchon mein baanto?`,
  shareKids: 'Kitne bachche',
  leftOver: 'bache',
  numberLine: 'Jo number line par aage hai, woh bada hai.',
  flowTap: 'Kisi bhi step ko dabao.',
  slideFar: 'bahut kam friction, door tak fisla',
  slideSome: 'thoda friction',
  slideStop: 'zyada friction, jaldi ruka',
  surface: 'Zameen chuno',
  drawing: 'Saathi diagram bana raha hai…',
  diagramTitle: (idea) => `Diagram: ${idea}`,
};

const en: UiStrings = {
  skip: 'Skip to lesson',
  home: 'Saathi home',
  stars: (n) => `${n} stars earned`,
  language: 'Speaking language',
  keys: 'Keys and providers',
  tapMic: 'Tap the mic and talk to Saathi.',
  hintIdle: 'Tap the mic and speak',
  hintListening: 'Listening… go ahead',
  hintThinking: 'Thinking…',
  hintSpeaking: 'Saathi is speaking…',
  hintShy: 'Take your time…',
  micStart: 'Start speaking',
  micStop: 'Stop speaking',
  micThinking: 'Saathi is thinking',
  micInterrupt: 'Stop Saathi and speak',
  youSaid: 'You said: ',
  choose: 'Choose',
  question: (n, t) => `Question ${n} of ${t}`,
  repeat: 'Say it again',
  slower: 'Slower please',
  typeInstead: 'Type instead',
  typeLabel: 'Can’t speak right now? Type here:',
  typeNoVoice: 'Speaking doesn’t work in this browser. Open Saathi in Chrome, or type here:',
  typeNoPermission: 'The microphone is blocked. Allow it in the browser, or type here:',
  typeNoNetwork: 'No internet, so speech can’t be recognised. Type your question here:',
  typePlaceholder: 'what is a fraction…',
  send: 'Send',
  demo: 'Watch a demo',
  demoRunning: 'Demo running…',
  demoStop: 'Stop demo',
  parents: 'Parents & teachers',
  network: 'The network is slow. Wait a second, then tap the mic.',
  lessons: 'Lessons',
  listening: 'Listening',
  voice: 'Voice',
  offlineLessons: 'offline lessons',
  browser: 'browser',
  offlineHinglish: 'Offline lessons are in Hinglish.',
  keyRejected: 'A key was rejected. Using the browser or offline lessons instead. Check it in Keys and providers.',
  voiceFallback: 'The server voice isn’t working right now. Using the browser voice.',
  listenFallback: 'Server listening isn’t working right now. Using the browser’s speech recognition.',
  micHelp: 'Microphone access was blocked. Close any bubble or app drawing over the screen (chat heads, screen filters, recorders), then tap the lock 🔒 in the address bar, set Microphone to Allow, and tap the mic again.',
  noMic: 'No microphone found on this device. Type your question here.',
  fractionCaption: (n, p) => `${n} of ${p} parts. Tap the parts.`,
  percentCaption: (n) => `${n} out of 100. Move the slider:`,
  width: 'Length',
  height: 'Width',
  shareEqual: (per) => `Equal! ${per} each`,
  shareLeft: (left) => `Not equal, ${left} left over`,
  shareAsk: (t) => `Share ${t} among how many children?`,
  shareKids: 'How many children',
  leftOver: 'left',
  numberLine: 'Further along the number line means bigger.',
  flowTap: 'Tap any step.',
  slideFar: 'very little friction, slides far',
  slideSome: 'some friction',
  slideStop: 'lots of friction, stops quickly',
  surface: 'Choose a surface',
  drawing: 'Saathi is drawing a diagram…',
  diagramTitle: (idea) => `Diagram: ${idea}`,
};

const mr: UiStrings = {
  skip: 'धड्याकडे जा',
  home: 'साथी होम',
  stars: (n) => `${n} तारे मिळाले`,
  language: 'बोलण्याची भाषा',
  keys: 'कीज आणि प्रोव्हायडर्स',
  tapMic: 'माइक दाबा आणि साथीशी बोला.',
  hintIdle: 'माइक दाबा आणि बोला',
  hintListening: 'ऐकतो आहे… बोला',
  hintThinking: 'विचार करतो आहे…',
  hintSpeaking: 'साथी बोलतो आहे…',
  hintShy: 'काही हरकत नाही, सावकाश बोला…',
  micStart: 'बोलायला सुरुवात करा',
  micStop: 'बोलणे थांबवा',
  micThinking: 'साथी विचार करतो आहे',
  micInterrupt: 'साथीला थांबवा आणि बोला',
  youSaid: 'तुम्ही म्हणालात: ',
  choose: 'निवडा',
  question: (n, t) => `प्रश्न ${n} / ${t}`,
  repeat: 'पुन्हा सांगा',
  slower: 'हळू सांगा',
  typeInstead: 'लिहून विचारा',
  typeLabel: 'बोलता येत नाही? इथे लिहा:',
  typeNoVoice: 'या ब्राउझरमध्ये बोलून विचारता येत नाही. Chrome मध्ये उघडा, किंवा इथे लिहा:',
  typeNoPermission: 'माइकची परवानगी मिळाली नाही. ब्राउझरमध्ये माइक चालू करा, किंवा इथे लिहा:',
  typeNoNetwork: 'इंटरनेट नाही, त्यामुळे आवाज ओळखता येत नाही. इथे लिहून विचारा:',
  typePlaceholder: 'अपूर्णांक म्हणजे काय…',
  send: 'पाठवा',
  demo: 'डेमो पहा',
  demoRunning: 'डेमो चालू आहे…',
  demoStop: 'डेमो थांबवा',
  parents: 'पालक आणि शिक्षक',
  network: 'नेटवर्क कमकुवत आहे. थोडं थांबा, मग माइक दाबा.',
  lessons: 'धडे',
  listening: 'ऐकणे',
  voice: 'आवाज',
  offlineLessons: 'ऑफलाइन धडे',
  browser: 'ब्राउझर',
  offlineHinglish: 'ऑफलाइन धडे हिंग्लिशमध्ये आहेत.',
  keyRejected: 'की चालली नाही. ब्राउझर किंवा ऑफलाइन धडे वापरत आहोत. कीज आणि प्रोव्हायडर्समध्ये तपासा.',
  voiceFallback: 'सर्व्हरचा आवाज आत्ता चालत नाही. ब्राउझरचा आवाज वापरत आहोत.',
  listenFallback: 'सर्व्हरवरून ऐकणे आत्ता चालत नाही. ब्राउझरवरून ऐकत आहोत.',
  micHelp: 'माइकची परवानगी मिळाली नाही. स्क्रीनवर कोणताही बबल किंवा पॉपअप असेल (चॅट हेड, स्क्रीन फिल्टर, रेकॉर्डर) तर तो बंद करा. मग ॲड्रेस बारमधील कुलूप 🔒 वर टॅप करून Microphone ला Allow करा आणि पुन्हा माइक दाबा.',
  noMic: 'या फोनमध्ये माइक सापडला नाही. इथे लिहून विचारा.',
  fractionCaption: (n, p) => `${p} पैकी ${n} तुकडे. तुकड्यांवर टॅप करा.`,
  percentCaption: (n) => `100 पैकी ${n}. स्लायडर सरकवा:`,
  width: 'लांबी',
  height: 'रुंदी',
  shareEqual: (per) => `समान! प्रत्येकाला ${per}`,
  shareLeft: (left) => `समान नाही, ${left} उरले`,
  shareAsk: (t) => `${t} वस्तू किती मुलांमध्ये वाटायच्या?`,
  shareKids: 'किती मुले',
  leftOver: 'उरले',
  numberLine: 'संख्यारेषेवर जी पुढे, ती मोठी.',
  flowTap: 'कोणत्याही टप्प्यावर टॅप करा.',
  slideFar: 'खूप कमी घर्षण, लांब घसरले',
  slideSome: 'थोडे घर्षण',
  slideStop: 'जास्त घर्षण, लवकर थांबले',
  surface: 'जमीन निवडा',
  drawing: 'साथी आकृती काढतो आहे…',
  diagramTitle: (idea) => `आकृती: ${idea}`,
};

const ta: UiStrings = {
  skip: 'பாடத்துக்குச் செல்',
  home: 'சாத்தி முகப்பு',
  stars: (n) => `${n} நட்சத்திரங்கள் கிடைத்தன`,
  language: 'பேசும் மொழி',
  keys: 'கீகள் மற்றும் வழங்குநர்கள்',
  tapMic: 'மைக்கை அழுத்தி சாத்தியுடன் பேசு.',
  hintIdle: 'மைக்கை அழுத்திப் பேசு',
  hintListening: 'கேட்கிறேன்… பேசு',
  hintThinking: 'யோசிக்கிறேன்…',
  hintSpeaking: 'சாத்தி பேசுகிறார்…',
  hintShy: 'பரவாயில்லை, மெதுவாகப் பேசு…',
  micStart: 'பேசத் தொடங்கு',
  micStop: 'பேசுவதை நிறுத்து',
  micThinking: 'சாத்தி யோசிக்கிறார்',
  micInterrupt: 'சாத்தியை நிறுத்திப் பேசு',
  youSaid: 'நீ சொன்னது: ',
  choose: 'தேர்ந்தெடு',
  question: (n, t) => `கேள்வி ${n} / ${t}`,
  repeat: 'மீண்டும் சொல்',
  slower: 'மெதுவாகச் சொல்',
  typeInstead: 'எழுதிக் கேள்',
  typeLabel: 'பேச முடியவில்லையா? இங்கே எழுது:',
  typeNoVoice: 'இந்த உலாவியில் பேசிக் கேட்க முடியாது. Chrome-இல் திற, அல்லது இங்கே எழுது:',
  typeNoPermission: 'மைக் அனுமதி கிடைக்கவில்லை. உலாவியில் மைக்கை அனுமதி, அல்லது இங்கே எழுது:',
  typeNoNetwork: 'இணையம் இல்லை, அதனால் குரலை அறிய முடியவில்லை. இங்கே எழுதிக் கேள்:',
  typePlaceholder: 'பின்னம் என்றால் என்ன…',
  send: 'அனுப்பு',
  demo: 'டெமோ பார்',
  demoRunning: 'டெமோ ஓடுகிறது…',
  demoStop: 'டெமோவை நிறுத்து',
  parents: 'பெற்றோர் & ஆசிரியர்கள்',
  network: 'இணையம் மெதுவாக உள்ளது. சற்று காத்திரு, பிறகு மைக்கை அழுத்து.',
  lessons: 'பாடங்கள்',
  listening: 'கேட்பது',
  voice: 'குரல்',
  offlineLessons: 'ஆஃப்லைன் பாடங்கள்',
  browser: 'உலாவி',
  offlineHinglish: 'ஆஃப்லைன் பாடங்கள் ஹிங்லிஷில் உள்ளன.',
  keyRejected: 'கீ ஏற்கப்படவில்லை. உலாவி அல்லது ஆஃப்லைன் பாடங்கள் பயன்படுகின்றன. கீகள் பகுதியில் சரிபார்.',
  voiceFallback: 'சர்வர் குரல் இப்போது வேலை செய்யவில்லை. உலாவி குரல் பயன்படுகிறது.',
  listenFallback: 'சர்வர் கேட்பது இப்போது வேலை செய்யவில்லை. உலாவி மூலம் கேட்கிறேன்.',
  micHelp: 'மைக் அனுமதி தடுக்கப்பட்டது. திரையின் மேல் ஏதாவது பபிள் அல்லது பாப்அப் இருந்தால் (சாட் ஹெட், ஸ்கிரீன் ஃபில்டர், ரெக்கார்டர்) அதை மூடு. பிறகு முகவரிப் பட்டியில் பூட்டு 🔒 ஐத் தொட்டு Microphone-ஐ Allow செய், மீண்டும் மைக்கை அழுத்து.',
  noMic: 'இந்தச் சாதனத்தில் மைக் இல்லை. இங்கே எழுதிக் கேள்.',
  fractionCaption: (n, p) => `${p}-இல் ${n} துண்டுகள். துண்டுகளைத் தொடு.`,
  percentCaption: (n) => `100-இல் ${n}. ஸ்லைடரை நகர்த்து:`,
  width: 'நீளம்',
  height: 'அகலம்',
  shareEqual: (per) => `சமம்! ஒவ்வொருவருக்கும் ${per}`,
  shareLeft: (left) => `சமம் இல்லை, ${left} மீதி`,
  shareAsk: (t) => `${t} பொருட்களை எத்தனை குழந்தைகளுக்குப் பிரிப்பது?`,
  shareKids: 'எத்தனை குழந்தைகள்',
  leftOver: 'மீதி',
  numberLine: 'எண் கோட்டில் முன்னால் இருப்பது பெரியது.',
  flowTap: 'எந்தப் படியையும் தொடு.',
  slideFar: 'மிகக் குறைந்த உராய்வு, தூரம் சறுக்கியது',
  slideSome: 'கொஞ்சம் உராய்வு',
  slideStop: 'அதிக உராய்வு, சீக்கிரம் நின்றது',
  surface: 'தரையைத் தேர்ந்தெடு',
  drawing: 'சாத்தி படம் வரைகிறார்…',
  diagramTitle: (idea) => `படம்: ${idea}`,
};

const bn: UiStrings = {
  skip: 'পাঠে যাও',
  home: 'সাথী হোম',
  stars: (n) => `${n}টি তারা পেয়েছ`,
  language: 'বলার ভাষা',
  keys: 'কী এবং প্রোভাইডার',
  tapMic: 'মাইক টিপে সাথীর সাথে কথা বলো।',
  hintIdle: 'মাইক টিপে বলো',
  hintListening: 'শুনছি… বলো',
  hintThinking: 'ভাবছি…',
  hintSpeaking: 'সাথী বলছে…',
  hintShy: 'কোনো ব্যাপার না, আস্তে বলো…',
  micStart: 'বলা শুরু করো',
  micStop: 'বলা থামাও',
  micThinking: 'সাথী ভাবছে',
  micInterrupt: 'সাথীকে থামিয়ে বলো',
  youSaid: 'তুমি বললে: ',
  choose: 'বেছে নাও',
  question: (n, t) => `প্রশ্ন ${n} / ${t}`,
  repeat: 'আবার বলো',
  slower: 'আস্তে বলো',
  typeInstead: 'লিখে জিজ্ঞেস করো',
  typeLabel: 'বলতে পারছ না? এখানে লেখো:',
  typeNoVoice: 'এই ব্রাউজারে বলে জিজ্ঞেস করা যায় না। Chrome-এ খোলো, বা এখানে লেখো:',
  typeNoPermission: 'মাইকের অনুমতি পাওয়া যায়নি। ব্রাউজারে মাইক চালু করো, বা এখানে লেখো:',
  typeNoNetwork: 'ইন্টারনেট নেই, তাই কথা চেনা যাচ্ছে না। এখানে লিখে জিজ্ঞেস করো:',
  typePlaceholder: 'ভগ্নাংশ কী…',
  send: 'পাঠাও',
  demo: 'ডেমো দেখো',
  demoRunning: 'ডেমো চলছে…',
  demoStop: 'ডেমো থামাও',
  parents: 'অভিভাবক ও শিক্ষক',
  network: 'নেটওয়ার্ক দুর্বল। একটু অপেক্ষা করো, তারপর মাইক টেপো।',
  lessons: 'পাঠ',
  listening: 'শোনা',
  voice: 'কণ্ঠ',
  offlineLessons: 'অফলাইন পাঠ',
  browser: 'ব্রাউজার',
  offlineHinglish: 'অফলাইন পাঠগুলো হিংলিশে।',
  keyRejected: 'কী কাজ করেনি। ব্রাউজার বা অফলাইন পাঠ চলছে। কী এবং প্রোভাইডারে দেখে নাও।',
  voiceFallback: 'সার্ভারের কণ্ঠ এখন কাজ করছে না। ব্রাউজারের কণ্ঠ চলছে।',
  listenFallback: 'সার্ভার থেকে শোনা এখন কাজ করছে না। ব্রাউজার দিয়ে শুনছি।',
  micHelp: 'মাইকের অনুমতি আটকে গেছে। স্ক্রিনের উপরে কোনো বাবল বা পপআপ থাকলে (চ্যাট হেড, স্ক্রিন ফিল্টার, রেকর্ডার) বন্ধ করো। তারপর ঠিকানার ঘরে তালা 🔒 টেপো, Microphone-কে Allow করো, আবার মাইক টেপো।',
  noMic: 'এই ফোনে মাইক পাওয়া যায়নি। এখানে লিখে জিজ্ঞেস করো।',
  fractionCaption: (n, p) => `${p}টির মধ্যে ${n}টি টুকরো। টুকরোয় টেপো।`,
  percentCaption: (n) => `100-র মধ্যে ${n}। স্লাইডার সরাও:`,
  width: 'দৈর্ঘ্য',
  height: 'প্রস্থ',
  shareEqual: (per) => `সমান! প্রত্যেকে ${per}টি`,
  shareLeft: (left) => `সমান নয়, ${left}টি বাকি`,
  shareAsk: (t) => `${t}টি জিনিস কতজন শিশুর মধ্যে ভাগ করবে?`,
  shareKids: 'কতজন শিশু',
  leftOver: 'বাকি',
  numberLine: 'সংখ্যারেখায় যে এগিয়ে, সে বড়।',
  flowTap: 'যেকোনো ধাপে টেপো।',
  slideFar: 'খুব কম ঘর্ষণ, অনেক দূর পিছলেছে',
  slideSome: 'একটু ঘর্ষণ',
  slideStop: 'বেশি ঘর্ষণ, তাড়াতাড়ি থেমেছে',
  surface: 'মেঝে বেছে নাও',
  drawing: 'সাথী ছবি আঁকছে…',
  diagramTitle: (idea) => `ছবি: ${idea}`,
};

export const STRINGS: Partial<Record<Lang, UiStrings>> = { hi, en, mr, ta, bn };
export const HTML_LANG: Record<Lang, string> = Object.fromEntries(Object.values(LANGUAGES).map((l) => [l.code, l.htmlLang])) as Record<Lang, string>;
export const strings = (lang: Lang): UiStrings => STRINGS[lang] || STRINGS.en || (STRINGS.hi as UiStrings);
