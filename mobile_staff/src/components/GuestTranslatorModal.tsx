import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import {
  useAudioRecorder,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import { useAppTheme } from '../contexts/ThemeContext';
import { translateForGuest, translateVoiceForGuest } from '../services/staffAiService';
import { safeOpenUrl } from '../utils/linking';

export type TranslatorContext = 'housekeeping' | 'transport' | 'maintenance' | 'service' | 'general';
type TargetLang = 'en' | 'ko' | 'zh' | 'ja';

export interface GuestTranslatorModalProps {
  visible: boolean;
  onClose: () => void;
  initialContext?: TranslatorContext;
  guestPhone?: string;
  guestName?: string;
}

interface PhraseItem {
  id: string;
  category: Exclude<TranslatorContext, 'general'>;
  vi: string;
  translations: Record<TargetLang, { text: string; pronunciation?: string }>;
}

const LANGUAGES: { key: TargetLang; code: string; label: string; bcp47: string }[] = [
  { key: 'en', code: 'EN', label: 'English', bcp47: 'en-US' },
  { key: 'ko', code: 'KR', label: '한국어', bcp47: 'ko-KR' },
  { key: 'zh', code: 'CN', label: '中文', bcp47: 'zh-CN' },
  { key: 'ja', code: 'JP', label: '日本語', bcp47: 'ja-JP' },
];

// Tốc độ đọc tự nhiên, rõ chữ, không quá chậm và không quá nhanh
const SPEECH_RATE = 0.92;
const MAX_RECORD_SECONDS = 25;

const CONTEXT_TABS: { key: Exclude<TranslatorContext, 'general'>; label: string; icon: string }[] = [
  { key: 'housekeeping', label: 'Buồng phòng', icon: 'bed-outline' },
  { key: 'transport', label: 'Đội xe', icon: 'car-sport-outline' },
  { key: 'service', label: 'Phục vụ', icon: 'restaurant-outline' },
  { key: 'maintenance', label: 'Kỹ thuật', icon: 'construct-outline' },
];

const OFFLINE_PHRASES: PhraseItem[] = [
  // BUỒNG PHÒNG
  {
    id: 'hk_1',
    category: 'housekeeping',
    vi: 'Xin chào, em là nhân viên Buồng phòng. Em xin phép vào dọn phòng khoảng 15 phút được không ạ?',
    translations: {
      en: { text: 'Hello, I am from Housekeeping. May I come in to clean your room for about 15 minutes?' },
      ko: {
        text: '안녕하세요, 객실 청소 담당자입니다. 약 15분 정도 객실을 청소해도 괜찮으실까요?',
        pronunciation: 'Annyeonghaseyo, gaeksil cheongso damdangja-imnida. Yak 15bun jeongdo cheongsohaedo gwaenchanheusilkkayo?',
      },
      zh: {
        text: '您好，我是客房服务员。请问现在可以进来为您打扫房间吗？大约需要15分钟。',
        pronunciation: 'Nín hǎo, wǒ shì kèfáng fúwùyuán. Qǐngwèn xiànzài kěyǐ jìnlái wèi nín dǎsǎo fángjiān ma?',
      },
      ja: {
        text: 'こんにちは、客室清掃のスタッフです。15分ほどお部屋をお掃除してもよろしいでしょうか？',
        pronunciation: 'Konnichiwa, kyakushitsu seisō no sutaffu desu. 15-fun hodo o-heya o o-sōji shitemo yoroshii deshō ka?',
      },
    },
  },
  {
    id: 'hk_2',
    category: 'housekeeping',
    vi: 'Quý khách có cần thêm khăn tắm, nước suối hay đồ dùng phòng tắm không ạ?',
    translations: {
      en: { text: 'Would you like extra bath towels, bottled water, or bathroom amenities?' },
      ko: {
        text: '수건, 생수 또는 욕실 어메니티를 추가로 더 필요하신가요?',
        pronunciation: 'Sugeon, saengsu ttoneun yoksil eomenitireul chugaro deo piryohasingayo?',
      },
      zh: {
        text: '请问您需要额外添加浴巾、矿泉水或洗漱用品吗？',
        pronunciation: 'Qǐngwèn nín xūyào éwài tiānjiā yùjīn, kuàngquánshuǐ huò xǐshù yòngpǐn ma?',
      },
      ja: {
        text: '追加のバスタオル、お水、またはアメニティは必要でしょうか？',
        pronunciation: 'Tsuika no basutaoru, o-mizu, matawa ameniti wa hitsuyō deshō ka?',
      },
    },
  },
  {
    id: 'hk_3',
    category: 'housekeeping',
    vi: 'Em xin phép kiểm tra Minibar và đồ đạc trong phòng để hỗ trợ thủ tục trả phòng nhanh cho Quý khách ạ.',
    translations: {
      en: { text: 'May I kindly check the minibar and room items to assist with your express check-out?' },
      ko: {
        text: '빠른 체크아웃을 도와드리기 위해 미니바와 객실 상태를 잠시 확인해도 될까요?',
        pronunciation: 'Ppareun chekeu-auseul dowadeurigi wihae minibawa gaeksil sangtaereul jamsi hwaginhaedo doelkkayo?',
      },
      zh: {
        text: '为了帮您快速办理退房，请问可以检查一下迷你吧和房间物品吗？',
        pronunciation: 'Wèile bāng nín kuàisù bànlǐ tuìfáng, qǐngwèn kěyǐ jiǎnchá yīxià mínǐbā hé fángjiān wùpǐn ma?',
      },
      ja: {
        text: 'スムーズなチェックアウトのため、ミニバーとお部屋の確認をさせていただいてもよろしいでしょうか？',
        pronunciation: 'Sumūzu na chekkuauto no tame, minibā to o-heya no kakunin o sasete itadaitemo yoroshii deshō ka?',
      },
    },
  },
  {
    id: 'hk_4',
    category: 'housekeeping',
    vi: 'Em đã dọn phòng xong rồi ạ. Chúc Quý khách có kỳ nghỉ thật vui vẻ tại Đà Nẵng!',
    translations: {
      en: { text: 'Your room has been cleaned and refreshed. Wishing you a wonderful stay in Da Nang!' },
      ko: {
        text: '객실 청소가 완료되었습니다. 다낭에서 즐겁고 편안한 시간 보내세요!',
        pronunciation: 'Gaeksil cheongsoga wanryodoeeotseumnida. Danang-eseo jeulgeopgo pyeonanhan sigan bonaeseyo!',
      },
      zh: {
        text: '房间已经为您打扫完毕。祝您在岘港度过愉快舒适的假期！',
        pronunciation: 'Fángjiān yǐjīng wèi nín dǎsǎo wánbì. Zhù nín zài Xiàngǎng dùguò yúkuài shūshì de jiàqī!',
      },
      ja: {
        text: 'お部屋の清掃が完了いたしました。ダナンで素敵なご滞在をお楽しみください！',
        pronunciation: 'O-heya no seisō ga kanryō itashimashita. Danan de suteki na go-taizai o o-tanoshimi kudasai!',
      },
    },
  },

  // ĐỘI XE
  {
    id: 'tr_1',
    category: 'transport',
    vi: 'Xin chào Quý khách! Em là tài xế của Khách sạn TA Đà Nẵng. Xe đang đợi sẵn ở cổng đón khách ạ.',
    translations: {
      en: { text: 'Welcome! I am your driver from TA Hotel Da Nang. Our vehicle is waiting right outside the arrival gate.' },
      ko: {
        text: '안녕하세요! TA 다낭 호텔 전담 기사입니다. 입국장 출구 앞에서 차량이 대기하고 있습니다.',
        pronunciation: 'Annyeonghaseyo! TA Danang hotel jeondam gisa-imnida. Ipgukjang chulgu apeseo charyang-i daegihago itseumnida.',
      },
      zh: {
        text: '您好！我是岘港TA酒店的专车司机，车辆已在到达口外等候您。',
        pronunciation: 'Nín hǎo! Wǒ shì Xiàngǎng TA jiǔdiàn de zhuānchē sījī, chēliàng yǐ zài dàodákǒu wài děnghòu nín.',
      },
      ja: {
        text: 'ようこそ！TAホテル・ダナンの専属ドライバーです。到着ゲートの前でお車をご用意してお待ちしております。',
        pronunciation: 'Yōkoso! TA Hoteru Danan no senzoku doraibā desu. Tōchaku gēto no mae de o-kuruma o go-yōi shite omachi shite orimasu.',
      },
    },
  },
  {
    id: 'tr_2',
    category: 'transport',
    vi: 'Để em hỗ trợ cất hành lý lên xe. Mời Quý khách lên xe và thắt dây an toàn ạ.',
    translations: {
      en: { text: 'Let me assist with your luggage. Please step inside and fasten your seatbelt.' },
      ko: {
        text: '짐을 차에 실어 드리겠습니다. 편하게 탑승하시고 안전벨트를 착용해 주세요.',
        pronunciation: 'Jimeul chae sireo deurigetseumnida. Pyeonhage tapseunghasigo anjeonbelteureul chagyonghae juseyo.',
      },
      zh: {
        text: '请让我帮您放行李。请上车并系好安全带。',
        pronunciation: 'Qǐng ràng wǒ bāng nín fàng xínglǐ. Qǐng shàngchē bìng jì hǎo ānquándài.',
      },
      ja: {
        text: 'お荷物をお運びいたします。どうぞご乗車になり、シートベルトをお締めください。',
        pronunciation: 'O-nimotsu o o-hakobi itashimasu. Dōzo go-jōsha ni nari, shītoberuto o o-shime kudasai.',
      },
    },
  },
  {
    id: 'tr_3',
    category: 'transport',
    vi: 'Quý khách vui lòng đợi em khoảng 5 phút, xe đang tiến vào điểm đón ngay bây giờ ạ.',
    translations: {
      en: { text: 'Please wait about 5 minutes — our car is arriving at the pickup point right now.' },
      ko: {
        text: '잠시 5분만 기다려 주세요. 지금 픽업 장소로 바로 진입하고 있습니다.',
        pronunciation: 'Jamsi 5bunman gidaryeo juseyo. Jigeum pigeop jangsoro baro jiniphago itseumnida.',
      },
      zh: {
        text: '请稍等约5分钟，车辆正在驶入接送点。',
        pronunciation: 'Qǐng shāoděng yuē 5 fēnzhōng, chēliàng zhèngzài shǐrù jiēsòngdiǎn.',
      },
      ja: {
        text: '恐れ入りますが5分ほどお待ちください。ただいまお迎え場所へ向かっております。',
        pronunciation: 'Osoreirimasu ga 5-fun hodo o-machi kudasai. Tadaima o-mukae basho e mukatte orimasu.',
      },
    },
  },
  {
    id: 'tr_4',
    category: 'transport',
    vi: 'Đã đến nơi rồi ạ! Quý khách vui lòng kiểm tra lại điện thoại, ví và hành lý trước khi xuống xe nhé.',
    translations: {
      en: { text: 'We have arrived! Please double-check your phone, wallet, and luggage before stepping out.' },
      ko: {
        text: '도착했습니다! 내리시기 전에 휴대폰, 지갑 및 수하물을 꼭 확인해 주세요.',
        pronunciation: 'Dochakhaetseumnida! Naerisigi jeone hyudaepon, jigap mit suhamureul kkok hwaginhae juseyo.',
      },
      zh: {
        text: '我们已经到达目的地！下车前请检查好您的手机、钱包和随身行李。',
        pronunciation: 'Wǒmen yǐjīng dàodá mùdìdì! Xiàchē qián qǐng jiǎnchá hǎo nín de shǒujī, qiánbāo hé xínglǐ.',
      },
      ja: {
        text: '到着いたしました！お降りの前にスマートフォンやお財布、お荷物のお忘れ物がないかご確認ください。',
        pronunciation: 'Tōchaku itashimashita! O-ori no mae ni sumātofon ya o-saifu, o-nimotsu o go-kakunin kudasai.',
      },
    },
  },

  // PHỤC VỤ / F&B / SPA
  {
    id: 'sv_1',
    category: 'service',
    vi: 'Dạ em mang món ăn / dịch vụ Quý khách đã đặt lên phòng ạ. Chúc Quý khách ngon miệng!',
    translations: {
      en: { text: 'Here is your in-room dining order and requested service. Enjoy your meal!' },
      ko: {
        text: '주문하신 음식 및 객실 서비스를 가져왔습니다. 맛있게 드세요!',
        pronunciation: 'Jumunhasin eumsik mit gaeksil seobiseureul gajyeowatseumnida. Masitge deuseyo!',
      },
      zh: {
        text: '您好，您点的客房餐饮与服务已送达，祝您用餐愉快！',
        pronunciation: 'Nín hǎo, nín diǎn de kèfáng cānyǐn yǐ sòngdá, zhù nín yòngcān yúkuài!',
      },
      ja: {
        text: 'ご注文いただいたお食事・サービスをお持ちいたしました。どうぞごゆっくりお召し上がりください！',
        pronunciation: 'Go-chūmon itadaita o-shokuji o o-mochi itashimashita. Dōzo go-yukkuri o-meshiagari kudasai!',
      },
    },
  },
  {
    id: 'sv_2',
    category: 'service',
    vi: 'Chi phí dịch vụ này sẽ được ghi vào hóa đơn phòng để Quý khách thanh toán khi trả phòng ạ.',
    translations: {
      en: { text: 'This charge will be posted to your room folio for easy settlement upon check-out.' },
      ko: {
        text: '이용하신 금액은 객실 요금에 합산되어 체크아웃 시 한 번에 결제하실 수 있습니다.',
        pronunciation: 'Iyonghasin geumaegeun gaeksil yogeume hapsandoeeo chekeu-aut si gyeoljehasil su itseumnida.',
      },
      zh: {
        text: '本次服务费用将记入您的房账，退房时统一结算即可。',
        pronunciation: 'Běncì fúwù fèiyòng jiāng jìrù nín de fángzhàng, tuìfáng shí tǒngyī jiésuàn jíkě.',
      },
      ja: {
        text: 'こちらの料金はお部屋付けとさせていただき、チェックアウト時にまとめてご精算いただけます。',
        pronunciation: 'Kochira no ryōkin wa o-heya-zuke to sasete itadaki, chekkuauto-ji ni go-seisan itadakemasu.',
      },
    },
  },
  {
    id: 'sv_3',
    category: 'service',
    vi: 'Quý khách có bị dị ứng thực phẩm nào không ạ? Em sẽ dặn Bếp chuẩn bị cẩn thận hơn.',
    translations: {
      en: { text: 'Do you have any food allergies or dietary preferences? I will inform our chef right away.' },
      ko: {
        text: '혹시 음식 알레르기나 못 드시는 재료가 있으신가요? 셰프에게 미리 전달해 드리겠습니다.',
        pronunciation: 'Hoksi eumsik allereugina mot deusineun jaeryoga isseusingayo?',
      },
      zh: {
        text: '请问您有任何食物过敏或忌口吗？我会立即转告厨师。',
        pronunciation: 'Qǐngwèn nín yǒu rènhé shíwù guòmǐn huò jìkǒu ma? Wǒ huì lìjí zhuǎngào chúshī.',
      },
      ja: {
        text: '食物アレルギーやお苦手な食材はございますか？すぐにシェフへお伝えいたします。',
        pronunciation: 'Shokumotsu arerugī ya o-nigate na shokuzai wa gozaimasu ka?',
      },
    },
  },

  // KỸ THUẬT
  {
    id: 'mt_1',
    category: 'maintenance',
    vi: 'Xin lỗi vì sự bất tiện! Em là nhân viên Kỹ thuật, xin phép vào kiểm tra thiết bị trong khoảng 10 phút ạ.',
    translations: {
      en: { text: 'Apologies for the inconvenience! I am from Engineering. May I inspect the equipment for about 10 minutes?' },
      ko: {
        text: '불편을 드려 죄송합니다! 시설팀 직원입니다. 약 10분 정도 기기를 점검해도 괜찮을까요?',
        pronunciation: 'Bulpyeoneul deuryeo joesonghamnida! Siseoltim jiguon-imnida. Yak 10bun jeongdo jeomgeomhaedo gwaenchaneulkkayo?',
      },
      zh: {
        text: '非常抱歉给您带来不便！我是工程部维修人员，请问可以进来检查设备约10分钟吗？',
        pronunciation: 'Fēicháng bàoqiàn gěi nín dàilái bùbiàn! Wǒ shì gōngchéngbù wéixiū rényuán, kěyǐ jìnlái jiǎnchá 10 fēnzhōng ma?',
      },
      ja: {
        text: 'ご不便をおかけし申し訳ございません。設備担当です。10分ほど機器の点検をさせていただけますでしょうか？',
        pronunciation: 'Go-fuben o o-kake shi mōshiwake gozaimasen. Setsubi tantō desu. 10-pun hodo tenken sasete itadakemasu ka?',
      },
    },
  },
  {
    id: 'mt_2',
    category: 'maintenance',
    vi: 'Thiết bị đã được khắc phục hoàn toàn và hoạt động ổn định trở lại. Cảm ơn Quý khách đã thông cảm ạ!',
    translations: {
      en: { text: 'The issue has been fully resolved and the equipment is working properly again. Thank you for your patience!' },
      ko: {
        text: '문제가 완전히 해결되어 정상적으로 작동합니다. 양해해 주셔서 대단히 감사합니다!',
        pronunciation: 'Munjega wanjeonhi haegyeoldoeeo jeongsangjeogeuro jakdonghamnida. Gamsahamnida!',
      },
      zh: {
        text: '设备故障已完全修复并恢复正常使用，感谢您的理解与耐心！',
        pronunciation: 'Shèbèi gùzhàng yǐ wánquán xiūfù bìng huīfù zhèngcháng, gǎnxiè nín de lǐjiě!',
      },
      ja: {
        text: '修理が完了し、正常に動作するようになりました。ご協力いただき誠にありがとうございます！',
        pronunciation: 'Shūri ga kanryō shi, seijō ni dōsa suru yō ni narimashita. Go-kyōryoku arigatō gozaimasu!',
      },
    },
  },
];

export const GuestTranslatorModal: React.FC<GuestTranslatorModalProps> = ({
  visible,
  onClose,
  initialContext = 'housekeeping',
  guestPhone,
  guestName,
}) => {
  const insets = useSafeAreaInsets();
  const { isDark } = useAppTheme();
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const resolvedInitCat: Exclude<TranslatorContext, 'general'> =
    initialContext === 'general' ? 'housekeeping' : initialContext;

  const [targetLang, setTargetLang] = useState<TargetLang>('en');
  const [activeCategory, setActiveCategory] = useState<Exclude<TranslatorContext, 'general'>>(resolvedInitCat);
  const [inputText, setInputText] = useState('');
  const [translating, setTranslating] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    translated: string;
    pronunciation?: string;
    vi: string;
  } | null>(null);
  const [showCard, setShowCard] = useState<{
    id: string;
    translated: string;
    pronunciation?: string;
    vi: string;
    langLabel: string;
    langKey: TargetLang;
  } | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isRecordingRef = useRef(false);

  const stopSpeechSafe = useCallback(async () => {
    try {
      await Speech.stop();
    } catch {
      // ignore if speech module unavailable
    }
    setSpeakingId(null);
  }, []);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopRecordingRaw = useCallback(async (): Promise<string | null> => {
    clearTimer();
    isRecordingRef.current = false;
    setIsRecording(false);
    setRecordSeconds(0);
    try {
      await audioRecorder.stop();
      // Khôi phục loa ngoài (iOS thoát chế độ thu âm để TTS phát to rõ qua loa đáy)
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      return audioRecorder.uri || null;
    } catch {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      return null;
    }
  }, [audioRecorder, clearTimer]);

  useEffect(() => {
    if (visible) {
      setActiveCategory(initialContext === 'general' ? 'housekeeping' : initialContext);
      setAiResult(null);
      setShowCard(null);
      setSpeakingId(null);
    } else {
      stopSpeechSafe();
      if (isRecordingRef.current) {
        stopRecordingRaw();
      }
    }
    return () => {
      clearTimer();
    };
  }, [visible, initialContext, stopSpeechSafe, stopRecordingRaw, clearTimer]);

  const phrases = useMemo(
    () => OFFLINE_PHRASES.filter((p) => p.category === activeCategory),
    [activeCategory]
  );

  const currentLangMeta = LANGUAGES.find((l) => l.key === targetLang) || LANGUAGES[0];

  // Đọc câu bằng giọng bản xứ tốc độ vừa phải (rate = 0.92)
  const handleSpeak = useCallback(
    async (id: string, text: string, langKey: TargetLang) => {
      if (!text.trim()) return;
      if (speakingId === id) {
        await stopSpeechSafe();
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        return;
      }
      await stopSpeechSafe();
      if (isRecordingRef.current) {
        await stopRecordingRaw();
      }
      const langMeta = LANGUAGES.find((l) => l.key === langKey) || LANGUAGES[0];
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      try {
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
        setSpeakingId(id);
        Speech.speak(text, {
          language: langMeta.bcp47,
          rate: SPEECH_RATE,
          pitch: 1.0,
          volume: 1.0,
          useApplicationAudioSession: false,
          onDone: () => setSpeakingId((cur) => (cur === id ? null : cur)),
          onStopped: () => setSpeakingId((cur) => (cur === id ? null : cur)),
          onError: () => setSpeakingId((cur) => (cur === id ? null : cur)),
        });
      } catch {
        setSpeakingId(null);
        Alert.alert('Không hỗ trợ loa đọc', 'Thiết bị chưa bật tính năng đọc giọng nói (TTS).');
      }
    },
    [speakingId, stopSpeechSafe, stopRecordingRaw]
  );

  // Ghi âm giọng nói nhân viên -> gửi Gemini AI nghe, chép lời, dịch & tự động phát loa đọc
  const handleStopAndTranslateVoice = useCallback(async () => {
    const uri = await stopRecordingRaw();
    if (!uri) {
      Alert.alert('Lỗi ghi âm', 'Không lấy được đoạn ghi âm. Bạn vui lòng thử lại.');
      return;
    }

    setTranslating(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const res = await translateVoiceForGuest(uri, targetLang, activeCategory);
    setTranslating(false);

    if (res.success && res.data) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (res.data.spoken_text) {
        setInputText(res.data.spoken_text);
      }
      const nextResult = {
        translated: res.data.translated_text,
        pronunciation: res.data.pronunciation_hint,
        vi: res.data.back_translation_vi || res.data.spoken_text || '',
      };
      setAiResult(nextResult);
      // Tự động phát loa đọc bản dịch cho khách nghe ngay sau khi AI dịch xong
      setTimeout(() => {
        handleSpeak('ai_result', nextResult.translated, targetLang);
      }, 220);
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      Alert.alert('Chưa dịch được giọng nói', res.message || 'Vui lòng nói rõ hơn và thử lại.');
    }
  }, [stopRecordingRaw, targetLang, activeCategory, handleSpeak]);

  const handleToggleRecord = async () => {
    if (translating) return;

    if (isRecordingRef.current) {
      await handleStopAndTranslateVoice();
      return;
    }

    await stopSpeechSafe();

    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Cần quyền Micro', 'Vui lòng cấp quyền truy cập Micro trong Cài đặt để ghi âm và dịch bằng AI.');
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();

      isRecordingRef.current = true;
      setIsRecording(true);
      setRecordSeconds(0);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      clearTimer();
      timerRef.current = setInterval(() => {
        setRecordSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORD_SECONDS) {
            handleStopAndTranslateVoice();
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      console.warn('Lỗi bắt đầu ghi âm:', err);
      isRecordingRef.current = false;
      setIsRecording(false);
      Alert.alert('Không thể mở Micro', 'Vui lòng kiểm tra quyền Micro hoặc nhập văn bản để dịch.');
    }
  };

  const handleTranslateAi = async () => {
    const clean = inputText.trim();
    if (!clean) {
      Alert.alert('Chưa nhập nội dung', 'Vui lòng nhập câu tiếng Việt hoặc bấm nút Micro để nói.');
      return;
    }
    if (isRecordingRef.current) {
      await stopRecordingRaw();
    }
    await stopSpeechSafe();

    setTranslating(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const res = await translateForGuest(clean, targetLang, activeCategory);
    setTranslating(false);
    if (res.success && res.data) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const nextResult = {
        translated: res.data.translated_text,
        pronunciation: res.data.pronunciation_hint,
        vi: res.data.back_translation_vi || clean,
      };
      setAiResult(nextResult);
      setTimeout(() => {
        handleSpeak('ai_result', nextResult.translated, targetLang);
      }, 180);
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      Alert.alert('Thông báo', res.message || 'Không thể dịch lúc này.');
    }
  };

  const handleSendSms = (text: string) => {
    if (!guestPhone) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    safeOpenUrl(
      `sms:${guestPhone}?body=${encodeURIComponent(text)}`,
      'Thiết bị không hỗ trợ nhắn tin SMS.'
    );
  };

  const handleClose = () => {
    stopSpeechSafe();
    if (isRecordingRef.current) {
      stopRecordingRaw();
    }
    if (showCard) {
      setShowCard(null);
      return;
    }
    onClose();
  };

  const formatRecordTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.overlay}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={handleClose} />
          <View
            style={[
              styles.sheet,
              { paddingBottom: Math.max(insets.bottom + 8, 16) },
              !isDark && { backgroundColor: '#FFFFFF', borderTopColor: '#E2E8F0' },
            ]}
          >
            {/* Drag handle */}
            <View style={styles.handleWrap}>
              <View style={[styles.handleBar, !isDark && { backgroundColor: '#CBD5E1' }]} />
            </View>

            {/* Header */}
            <View style={[styles.header, !isDark && { borderBottomColor: '#F1F5F9' }]}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.brandSub}>CONCIERGE TRANSLATOR • LOA ĐỌC &amp; GHI ÂM AI</Text>
                <Text style={[styles.title, !isDark && { color: '#0F172A' }]} numberOfLines={1}>
                  Giao Tiếp Khách Quốc Tế
                </Text>
                {guestName ? (
                  <Text style={[styles.subtitle, !isDark && { color: '#64748B' }]} numberOfLines={1}>
                    Khách: {guestName}{guestPhone ? ` • ${guestPhone}` : ''}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                style={[styles.closeBtn, !isDark && { backgroundColor: '#F1F5F9' }]}
                onPress={handleClose}
                activeOpacity={0.75}
              >
                <Ionicons name="close" size={20} color={isDark ? '#94A3B8' : '#475569'} />
              </TouchableOpacity>
            </View>

            {/* Chọn ngôn ngữ khách */}
            <View style={styles.langRow}>
              {LANGUAGES.map((lang) => {
                const active = targetLang === lang.key;
                return (
                  <TouchableOpacity
                    key={lang.key}
                    style={[
                      styles.langPill,
                      !isDark && !active && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                      active && styles.langPillActive,
                    ]}
                    onPress={() => {
                      stopSpeechSafe();
                      setTargetLang(lang.key);
                      setAiResult(null);
                      Haptics.selectionAsync();
                    }}
                    activeOpacity={0.75}
                  >
                    <Text
                      style={[
                        styles.langCode,
                        !isDark && !active && { color: '#64748B' },
                        active && styles.langCodeActive,
                      ]}
                    >
                      {lang.code}
                    </Text>
                    <Text
                      style={[
                        styles.langLabel,
                        !isDark && !active && { color: '#334155' },
                        active && styles.langLabelActive,
                      ]}
                      numberOfLines={1}
                    >
                      {lang.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 18 }}
            >
              {/* 1. Dịch nhanh bằng AI (Hỗ trợ Ghi âm nói & Gõ chữ) */}
              <View
                style={[
                  styles.sectionBox,
                  !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                ]}
              >
                <View style={styles.sectionHeaderRow}>
                  <Text style={[styles.sectionHeading, !isDark && { color: '#475569' }]}>
                    DỊCH NHANH BẰNG AI
                  </Text>
                  {isRecording ? (
                    <View style={styles.recLiveBadge}>
                      <View style={styles.recDot} />
                      <Text style={styles.recLiveText}>Đang thu {formatRecordTimer(recordSeconds)}</Text>
                    </View>
                  ) : null}
                </View>

                <TextInput
                  style={[
                    styles.input,
                    !isDark && { backgroundColor: '#FFFFFF', borderColor: '#CBD5E1', color: '#0F172A' },
                  ]}
                  placeholder="Gõ tiếng Việt hoặc bấm nút Micro để nói, AI sẽ tự dịch & đọc..."
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  value={inputText}
                  onChangeText={setInputText}
                  editable={!isRecording && !translating}
                  multiline
                />

                {/* Hàng nút: Ghi âm giọng nói AI + Dịch chữ */}
                <View style={styles.translateActionRow}>
                  <TouchableOpacity
                    style={[
                      styles.micBtn,
                      isRecording && styles.micBtnRecording,
                      !isDark && !isRecording && { backgroundColor: '#EFF6FF', borderColor: '#93C5FD' },
                      translating && { opacity: 0.6 },
                    ]}
                    onPress={handleToggleRecord}
                    disabled={translating}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={isRecording ? 'stop-circle' : 'mic'}
                      size={17}
                      color={isRecording ? '#FFFFFF' : (isDark ? '#38BDF8' : '#0284C7')}
                      style={{ marginRight: 5 }}
                    />
                    <Text
                      style={[
                        styles.micBtnText,
                        isRecording && { color: '#FFFFFF' },
                        !isDark && !isRecording && { color: '#0284C7' },
                      ]}
                      numberOfLines={1}
                    >
                      {isRecording ? `Dừng & Dịch (${formatRecordTimer(recordSeconds)})` : 'Nói để AI dịch'}
                    </Text>
                  </TouchableOpacity>

                  {!isRecording ? (
                    <TouchableOpacity
                      style={[styles.translateBtn, translating && { opacity: 0.7 }]}
                      onPress={handleTranslateAi}
                      disabled={translating}
                      activeOpacity={0.8}
                    >
                      {translating ? (
                        <ActivityIndicator size="small" color="#0A0F1D" />
                      ) : (
                        <>
                          <Ionicons name="language" size={16} color="#0A0F1D" style={{ marginRight: 5 }} />
                          <Text style={styles.translateBtnText} numberOfLines={1}>
                            DỊCH ({currentLangMeta.code})
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>
                  ) : null}
                </View>

                {translating ? (
                  <View style={styles.translatingHintRow}>
                    <ActivityIndicator size="small" color="#F59E0B" style={{ marginRight: 8 }} />
                    <Text style={[styles.translatingHintText, !isDark && { color: '#B45309' }]}>
                      AI đang nghe, dịch sang {currentLangMeta.label} và chuẩn bị phát loa...
                    </Text>
                  </View>
                ) : null}

                {aiResult ? (
                  <View
                    style={[
                      styles.aiResultCard,
                      !isDark && { backgroundColor: '#FFFFFF', borderColor: '#7DD3FC' },
                    ]}
                  >
                    <Text style={[styles.aiResultMain, !isDark && { color: '#0F172A' }]}>
                      {aiResult.translated}
                    </Text>
                    {aiResult.pronunciation ? (
                      <Text style={[styles.pronText, !isDark && { color: '#0284C7' }]}>
                        Cách đọc: {aiResult.pronunciation}
                      </Text>
                    ) : null}
                    <Text style={[styles.viMeaningText, !isDark && { color: '#64748B' }]}>
                      Nghĩa: {aiResult.vi}
                    </Text>
                    <View style={styles.resultActions}>
                      <TouchableOpacity
                        style={[
                          styles.speakBtn,
                          speakingId === 'ai_result' && styles.speakBtnActive,
                        ]}
                        onPress={() => handleSpeak('ai_result', aiResult.translated, targetLang)}
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name={speakingId === 'ai_result' ? 'stop-circle' : 'volume-high'}
                          size={15}
                          color={speakingId === 'ai_result' ? '#FFFFFF' : '#0A0F1D'}
                          style={{ marginRight: 5 }}
                        />
                        <Text
                          style={[
                            styles.speakBtnText,
                            speakingId === 'ai_result' && { color: '#FFFFFF' },
                          ]}
                        >
                          {speakingId === 'ai_result' ? 'Dừng đọc' : 'Đọc loa'}
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.showGuestBtn}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setShowCard({
                            id: 'ai_result',
                            ...aiResult,
                            langLabel: currentLangMeta.label,
                            langKey: targetLang,
                          });
                        }}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="expand-outline" size={14} color="#0A0F1D" style={{ marginRight: 4 }} />
                        <Text style={styles.showGuestBtnText}>Phóng to</Text>
                      </TouchableOpacity>

                      {guestPhone ? (
                        <TouchableOpacity
                          style={[
                            styles.smsBtn,
                            !isDark && { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
                          ]}
                          onPress={() => handleSendSms(aiResult.translated)}
                          activeOpacity={0.75}
                        >
                          <Ionicons name="chatbubble-ellipses-outline" size={14} color="#059669" />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                ) : null}
              </View>

              {/* 2. Mẫu câu nghiệp vụ 1 chạm (Chạm câu để phát loa đọc ngay!) */}
              <View style={styles.phraseHeader}>
                <Text style={[styles.sectionHeading, !isDark && { color: '#475569' }]}>
                  MẪU CÂU NGHIỆP VỤ — CHẠM ĐỂ ĐỌC LOA
                </Text>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, marginBottom: 10 }}
              >
                {CONTEXT_TABS.map((tab) => {
                  const active = activeCategory === tab.key;
                  return (
                    <TouchableOpacity
                      key={tab.key}
                      style={[
                        styles.catChip,
                        !isDark && !active && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                        active && styles.catChipActive,
                      ]}
                      onPress={() => {
                        setActiveCategory(tab.key);
                        Haptics.selectionAsync();
                      }}
                      activeOpacity={0.75}
                    >
                      <Ionicons
                        name={tab.icon as any}
                        size={13}
                        color={active ? '#0A0F1D' : (isDark ? '#94A3B8' : '#64748B')}
                        style={{ marginRight: 4 }}
                      />
                      <Text
                        style={[
                          styles.catChipText,
                          !isDark && !active && { color: '#475569' },
                          active && styles.catChipTextActive,
                        ]}
                      >
                        {tab.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {phrases.map((item) => {
                const tr = item.translations[targetLang];
                const isSpeakingThis = speakingId === item.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[
                      styles.phraseCard,
                      !isDark && { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' },
                      isSpeakingThis && {
                        borderColor: '#10B981',
                        backgroundColor: isDark ? 'rgba(16, 185, 129, 0.14)' : '#ECFDF5',
                      },
                    ]}
                    onPress={() => handleSpeak(item.id, tr.text, targetLang)}
                    activeOpacity={0.8}
                  >
                    <View
                      style={[
                        styles.speakerCircle,
                        isSpeakingThis && styles.speakerCircleActive,
                        !isDark && !isSpeakingThis && { backgroundColor: '#FEF3C7' },
                      ]}
                    >
                      <Ionicons
                        name={isSpeakingThis ? 'stop' : 'volume-high'}
                        size={16}
                        color={isSpeakingThis ? '#FFFFFF' : '#D97706'}
                      />
                    </View>

                    <View style={{ flex: 1, marginHorizontal: 10 }}>
                      <Text style={[styles.phraseTranslated, !isDark && { color: '#0F172A' }]}>
                        {tr.text}
                      </Text>
                      {tr.pronunciation ? (
                        <Text style={[styles.phrasePron, !isDark && { color: '#0284C7' }]} numberOfLines={2}>
                          {tr.pronunciation}
                        </Text>
                      ) : null}
                      <Text style={[styles.phraseVi, !isDark && { color: '#64748B' }]}>
                        {item.vi}
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={[styles.expandIconBox, !isDark && { backgroundColor: '#F1F5F9' }]}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setShowCard({
                          id: item.id,
                          translated: tr.text,
                          pronunciation: tr.pronunciation,
                          vi: item.vi,
                          langLabel: currentLangMeta.label,
                          langKey: targetLang,
                        });
                      }}
                      activeOpacity={0.75}
                      accessibilityLabel="Phóng to cho khách đọc"
                    >
                      <Ionicons name="expand-outline" size={16} color={isDark ? '#94A3B8' : '#475569'} />
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Chế độ Phóng To Toàn Màn Hình để đưa thẳng cho khách đọc + phát loa (cùng Modal, an toàn iOS) */}
          {showCard ? (
            <View
              style={[
                styles.fullscreenCard,
                {
                  paddingTop: Math.max(insets.top + 16, 28),
                  paddingBottom: Math.max(insets.bottom + 20, 28),
                },
              ]}
            >
              <View style={styles.fullscreenTop}>
                <View style={styles.fullscreenLangBadge}>
                  <Ionicons name="globe-outline" size={14} color="#F59E0B" style={{ marginRight: 5 }} />
                  <Text style={styles.fullscreenLangText}>TA Hotel Da Nang • {showCard.langLabel}</Text>
                </View>
                <TouchableOpacity
                  style={styles.fullscreenCloseBtn}
                  onPress={() => {
                    stopSpeechSafe();
                    setShowCard(null);
                  }}
                  activeOpacity={0.75}
                >
                  <Ionicons name="close" size={24} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <View style={styles.fullscreenBody}>
                <Text style={styles.fullscreenMainText}>{showCard.translated}</Text>
                {showCard.pronunciation ? (
                  <Text style={styles.fullscreenPronText}>{showCard.pronunciation}</Text>
                ) : null}
              </View>

              <View style={styles.fullscreenFooter}>
                <Text style={styles.fullscreenViLabel}>Nghĩa tiếng Việt (cho nhân viên đối chiếu):</Text>
                <Text style={styles.fullscreenViText}>{showCard.vi}</Text>

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                  <TouchableOpacity
                    style={[
                      styles.fullscreenSpeakBtn,
                      speakingId === showCard.id && { backgroundColor: '#EF4444' },
                    ]}
                    onPress={() => handleSpeak(showCard.id, showCard.translated, showCard.langKey)}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={speakingId === showCard.id ? 'stop-circle' : 'volume-high'}
                      size={18}
                      color={speakingId === showCard.id ? '#FFFFFF' : '#0A0F1D'}
                      style={{ marginRight: 6 }}
                    />
                    <Text
                      style={[
                        styles.fullscreenSmsText,
                        speakingId === showCard.id && { color: '#FFFFFF' },
                      ]}
                    >
                      {speakingId === showCard.id ? 'Dừng đọc' : 'Đọc cho khách nghe'}
                    </Text>
                  </TouchableOpacity>

                  {guestPhone ? (
                    <TouchableOpacity
                      style={styles.fullscreenSmsBtn}
                      onPress={() => handleSendSms(showCard.translated)}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="chatbubble-ellipses" size={16} color="#0A0F1D" style={{ marginRight: 5 }} />
                      <Text style={styles.fullscreenSmsText}>SMS</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#111827',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    height: '88%',
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  handleBar: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#334155',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 10,
    marginBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1F2937',
  },
  brandSub: {
    fontSize: 10,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#F8FAFC',
    marginTop: 2,
  },
  subtitle: {
    fontSize: 11.5,
    color: '#94A3B8',
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  langRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
  },
  langPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 11,
    backgroundColor: '#0A0F1D',
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  langPillActive: {
    backgroundColor: '#F59E0B',
    borderColor: '#F59E0B',
  },
  langCode: {
    fontSize: 10,
    fontWeight: '900',
    color: '#94A3B8',
  },
  langCodeActive: {
    color: '#0A0F1D',
  },
  langLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#E2E8F0',
    marginTop: 1,
  },
  langLabelActive: {
    color: '#0A0F1D',
    fontWeight: '900',
  },
  sectionBox: {
    backgroundColor: '#0A0F1D',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1F2937',
    marginBottom: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 7,
  },
  sectionHeading: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: '#94A3B8',
  },
  recLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    gap: 5,
  },
  recDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  recLiveText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#EF4444',
  },
  input: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9,
    minHeight: 54,
    color: '#F8FAFC',
    fontSize: 13,
    textAlignVertical: 'top',
  },
  translateActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  micBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 40,
    borderRadius: 11,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.4)',
    paddingHorizontal: 10,
  },
  micBtnRecording: {
    backgroundColor: '#EF4444',
    borderColor: '#EF4444',
  },
  micBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#38BDF8',
  },
  translateBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F59E0B',
    height: 40,
    borderRadius: 11,
    paddingHorizontal: 10,
  },
  translateBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#0A0F1D',
    letterSpacing: 0.3,
  },
  translatingHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    paddingHorizontal: 4,
  },
  translatingHintText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FBBF24',
  },
  aiResultCard: {
    marginTop: 10,
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.45)',
    borderRadius: 12,
    padding: 11,
  },
  aiResultMain: {
    fontSize: 16,
    fontWeight: '800',
    color: '#F8FAFC',
    lineHeight: 22,
  },
  pronText: {
    fontSize: 11.5,
    color: '#38BDF8',
    fontStyle: 'italic',
    marginTop: 4,
  },
  viMeaningText: {
    fontSize: 11.5,
    color: '#94A3B8',
    marginTop: 5,
  },
  resultActions: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 10,
  },
  speakBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10B981',
    height: 36,
    borderRadius: 9,
    paddingHorizontal: 10,
  },
  speakBtnActive: {
    backgroundColor: '#EF4444',
  },
  speakBtnText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: '#0A0F1D',
  },
  showGuestBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#38BDF8',
    height: 36,
    borderRadius: 9,
    paddingHorizontal: 10,
  },
  showGuestBtnText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: '#0A0F1D',
  },
  smsBtn: {
    width: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    height: 36,
    borderRadius: 9,
  },
  phraseHeader: {
    marginBottom: 8,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  catChipActive: {
    backgroundColor: '#F59E0B',
    borderColor: '#F59E0B',
  },
  catChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#94A3B8',
  },
  catChipTextActive: {
    color: '#0A0F1D',
    fontWeight: '800',
  },
  phraseCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A0F1D',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 13,
    padding: 10,
    marginBottom: 8,
  },
  speakerCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  speakerCircleActive: {
    backgroundColor: '#10B981',
  },
  phraseTranslated: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#F8FAFC',
    lineHeight: 19,
  },
  phrasePron: {
    fontSize: 11,
    color: '#38BDF8',
    fontStyle: 'italic',
    marginTop: 3,
  },
  phraseVi: {
    fontSize: 11.5,
    color: '#94A3B8',
    marginTop: 4,
    lineHeight: 16,
  },
  expandIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenCard: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0A0F1D',
    paddingHorizontal: 22,
    justifyContent: 'space-between',
    zIndex: 99,
  },
  fullscreenTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fullscreenLangBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderColor: 'rgba(245, 158, 11, 0.4)',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  fullscreenLangText: {
    color: '#FBBF24',
    fontSize: 12,
    fontWeight: '800',
  },
  fullscreenCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenBody: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 20,
  },
  fullscreenMainText: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
    lineHeight: 38,
    letterSpacing: 0.2,
  },
  fullscreenPronText: {
    color: '#7DD3FC',
    fontSize: 15,
    fontStyle: 'italic',
    marginTop: 16,
    lineHeight: 22,
  },
  fullscreenFooter: {
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
    paddingTop: 14,
  },
  fullscreenViLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  fullscreenViText: {
    color: '#CBD5E1',
    fontSize: 13.5,
    lineHeight: 19,
  },
  fullscreenSpeakBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F59E0B',
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  fullscreenSmsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10B981',
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 16,
  },
  fullscreenSmsText: {
    color: '#0A0F1D',
    fontSize: 13,
    fontWeight: '900',
  },
});
