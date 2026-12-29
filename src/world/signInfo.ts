import { shuffle, type Rng } from '../core/math';
import type { SignKind } from './textures';

export type SignInfo = { kind: SignKind; name: string; group: string; desc: string };

export const SIGN_INFO: SignInfo[] = (
  [
    ['priority','Anayol','öncelik','Bu yoldaki araçlar kavşaklarda geçiş önceliğine sahiptir.'],
    ['priorityEnd','Anayol sonu','öncelik','Anayolun ve geçiş önceliğinin bittiğini bildirir.'],
    ['priorityAhead','Anayol–tali yol kavşağı','öncelik','İleride tali yolla kesişme var; geçiş hakkı sizdedir.'],
    ['stop','Dur','öncelik','Tamamen durun ve kavşaktaki araçlara yol verin.'],
    ['yield','Yol ver','öncelik','Anayoldaki araçlara geçiş hakkı verin.'],
    ['noOvertake','Öndeki taşıtı geçmek yasak','yasak','Bu kesimde öndeki motorlu taşıt geçilmez.'],
    ['noOvertakeEnd','Geçme yasağı sonu','yasak','Öndeki taşıtı geçme yasağı sona erdi.'],
    ['noLeft','Sola dönülmez','yasak','Kavşakta sola dönüş yasaktır.'],
    ['noRight','Sağa dönülmez','yasak','Kavşakta sağa dönüş yasaktır.'],
    ['noUturn','U dönüşü yapılmaz','yasak','Bu noktada geri dönüş (U dönüşü) yasaktır.'],
    ['noentry','Girişi olmayan yol','yasak','Bu yola taşıtla girilmez.'],
    ['noHorn','Sesli ikaz cihazlarının kullanımı yasak','yasak','Zorunlu haller dışında korna çalınmaz.'],
    ['noParking','Park etmek yasak','yasak','Park yasaktır; kısa süreli duraklama yapılabilir.'],
    ['noStopping','Duraklamak ve park etmek yasak','yasak','Ne duraklanır ne de park edilir.'],
    ['mustStraight','İleri mecburi yön','mecburi','Yalnızca ileri gidilebilir.'],
    ['mustLeft','Sola mecburi yön','mecburi','Yalnızca sola dönülebilir.'],
    ['mustRight','Sağa mecburi yön','mecburi','Yalnızca sağa dönülebilir.'],
    ['mustStraightLeft','İleri ve sola mecburi yön','mecburi','İleri gidilebilir veya sola dönülebilir.'],
    ['mustStraightRight','İleri ve sağa mecburi yön','mecburi','İleri gidilebilir veya sağa dönülebilir.'],
    ['mustLeftRight','Sağa ve sola mecburi yön','mecburi','Sağa veya sola dönülmelidir.'],
    ['keepRight','Sağdan gidiniz','mecburi','Engelin veya adanın sağından geçilir.'],
    ['roundabout','Ada etrafında dönünüz','mecburi','Dönel kavşakta ada etrafında dönülür.'],
    ['pedAhead','Yaya geçidi (uyarı)','tehlike','İleride yaya geçidi var; hızınızı azaltın.'],
    ['children','Okul geçidi / çocuklar','tehlike','Çocuklar yola çıkabilir; yavaşlayın.'],
    ['slippery','Kaygan yol','tehlike','Yol yüzeyi kaygan olabilir; ani hareketlerden kaçının.'],
    ['roadWorks','Yolda çalışma','tehlike','İleride yol çalışması var; yavaşlayın.'],
    ['curveL','Sola tehlikeli viraj','tehlike','İleride sola keskin viraj var.'],
    ['curveR','Sağa tehlikeli viraj','tehlike','İleride sağa keskin viraj var.'],
    ['roundaboutAhead','Dönel kavşak (uyarı)','tehlike','İleride dönel kavşak var.'],
    ['signalAhead','Işıklı işaret cihazı','tehlike','İleride trafik ışığı var.'],
    ['crosswalk','Yaya geçidi','bilgi','Yaya geçidinin yerini gösterir.'],
    ['oneway','Tek yönlü yol','bilgi','Trafik yalnızca ok yönünde akar.'],
    ['parking','Park yeri','bilgi','Park edilebilecek yeri gösterir.'],
    ['hospital','Hastane','bilgi','Yakında hastane olduğunu bildirir.'],
    ['bus','Durak','bilgi','Toplu taşıma durağını gösterir.'],
    ['direction','Yön levhası','bilgi','Gidilecek yerin yönünü gösterir.'],
    ['place','Meskûn mahal levhası','bilgi','Yerleşim yerine girildiğini bildirir.'],
  ] as [SignKind, string, string, string][]
).map(([kind, name, group, desc]) => ({ kind, name, group, desc }));

export const signName = (k: SignKind) => SIGN_INFO.find((s) => s.kind === k)?.name ?? k;

export type QuizQuestion = { sign: SignInfo; options: SignInfo[] };

/** Quiz round: distractors come preferably from the same group so it is not trivial. */
export function makeQuiz(rng: Rng, count = 10): QuizQuestion[] {
  return shuffle(rng, [...SIGN_INFO])
    .slice(0, count)
    .map((sign) => {
      const others = shuffle(rng, SIGN_INFO.filter((s) => s !== sign));
      const same = others.filter((s) => s.group === sign.group).slice(0, 2);
      const rest = others.filter((s) => !same.includes(s)).slice(0, 3 - same.length);
      return { sign, options: shuffle(rng, [sign, ...same, ...rest]) };
    });
}
