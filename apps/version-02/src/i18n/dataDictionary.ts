import type { LocaleCode } from './locales';

type Dict = Record<string, Partial<Record<LocaleCode, string>>>;

export const dataDictionary: Dict = {
  arriving:{ar:'دخول الميناء',en:'Arriving'},
  approaching:{ar:'الاقتراب من الرصيف',en:'Approaching berth'},
  moored:{ar:'راسية',en:'Moored'},
  departing:{ar:'مغادرة الميناء',en:'Departing'},
  underway:{ar:'جارٍ الإبحار',en:'Underway'},
  Berths: { ar: 'الأرصفة البحرية', en: 'Berths', fr: 'Postes à quai', es: 'Muelles', de: 'Liegeplätze', zh: '泊位', ru: 'Причалы', tr: 'Rıhtımlar', it: 'Banchine', pt: 'Berços', hi: 'बर्थ', ja: 'バース' },
  QuayWalls: { ar: 'حوائط الأرصفة', en: 'Quay walls', fr: 'Murs de quai', es: 'Muros de muelle', de: 'Kaimauern', zh: '码头墙', ru: 'Причальные стенки', tr: 'Rıhtım duvarları', it: 'Muri di banchina', pt: 'Muros de cais', hi: 'क्वे दीवारें', ja: '岸壁' },
  Tanks: { ar: 'محطات الخزانات والصب السائل', en: 'Liquid bulk & tank farms', fr: 'Réservoirs', es: 'Tanques', de: 'Tanks', zh: '储罐', ru: 'Резервуары', tr: 'Tanklar', it: 'Serbatoi', pt: 'Tanques', hi: 'टैंक', ja: 'タンク' },
  TerminalEquipment: { ar: 'الأوناش ومعدات التداول', en: 'Cranes & terminal equipment', fr: 'Équipements de terminal', es: 'Equipos de terminal', de: 'Terminalausrüstung', zh: '码头设备', ru: 'Оборудование терминалов', tr: 'Terminal ekipmanı', it: 'Attrezzature terminal', pt: 'Equipamento de terminal', hi: 'टर्मिनल उपकरण', ja: 'ターミナル設備' },
  Roads: { ar: 'شبكة الطرق والنقل', en: 'Road & haulage network', fr: 'Routes', es: 'Carreteras', de: 'Straßen', zh: '道路', ru: 'Дороги', tr: 'Yollar', it: 'Strade', pt: 'Estradas', hi: 'सड़कें', ja: '道路' },
  Railways: { ar: 'شبكة السكك الحديدية', en: 'Railways', fr: 'Voies ferrées', es: 'Ferrocarriles', de: 'Eisenbahnen', zh: '铁路', ru: 'Железные дороги', tr: 'Demiryolları', it: 'Ferrovie', pt: 'Ferrovias', hi: 'रेलवे', ja: '鉄道' },
  Warehouses: { ar: 'المستودعات والمخازن المغطاة', en: 'Covered warehouses', fr: 'Entrepôts', es: 'Almacenes', de: 'Lagerhallen', zh: '仓库', ru: 'Склады', tr: 'Depolar', it: 'Magazzini', pt: 'Armazéns', hi: 'गोदाम', ja: '倉庫' },
  AdministrativeBuildings: { ar: 'المباني الإدارية والخدمية', en: 'Administrative & service buildings', fr: 'Bâtiments administratifs', es: 'Edificios administrativos', de: 'Verwaltungsgebäude', zh: '行政建筑', ru: 'Административные здания', tr: 'İdari binalar', it: 'Edifici amministrativi', pt: 'Edifícios administrativos', hi: 'प्रशासनिक भवन', ja: '管理棟' },
  StorageYards: { ar: 'ساحات الحاويات والتخزين', en: 'Container & storage yards', fr: 'Aires de stockage', es: 'Patios de almacenamiento', de: 'Lagerflächen', zh: '堆场', ru: 'Складские площадки', tr: 'Depolama sahaları', it: 'Piazzali di stoccaggio', pt: 'Pátios de armazenagem', hi: 'भंडारण यार्ड', ja: '保管ヤード' },
  ParkingAreas: { ar: 'ساحات انتظار الشاحنات', en: 'Truck staging & parking', fr: 'Aires de stationnement', es: 'Áreas de estacionamiento', de: 'Parkflächen', zh: '停车区', ru: 'Парковочные зоны', tr: 'Park alanları', it: 'Aree di parcheggio', pt: 'Áreas de estacionamento', hi: 'पार्किंग क्षेत्र', ja: '駐車場' },
  Terminals: { ar: 'محطات التداول المتخصصة', en: 'Specialized cargo terminals', fr: 'Terminaux', es: 'Terminales', de: 'Terminals', zh: '码头', ru: 'Терминалы', tr: 'Terminaller', it: 'Terminal', pt: 'Terminais', hi: 'टर्मिनल', ja: 'ターミナル' },
  FunctionalZones: { ar: 'المناطق التشغيلية التخصصية', en: 'Operational zones', fr: 'Zones fonctionnelles', es: 'Zonas funcionales', de: 'Funktionszonen', zh: '功能区', ru: 'Функциональные зоны', tr: 'İşlevsel bölgeler', it: 'Zone funzionali', pt: 'Zonas funcionais', hi: 'कार्यात्मक क्षेत्र', ja: '機能ゾーン' },
  LandParcels: { ar: 'المساحات التشغيلية والاستثمارية', en: 'Operational & investment plots', fr: 'Parcelles foncières', es: 'Parcelas de terreno', de: 'Flurstücke', zh: '地块', ru: 'Земельные участки', tr: 'Arazi parselleri', it: 'Lotti di terreno', pt: 'Parcelas de terreno', hi: 'भूमि खंड', ja: '土地区画' },
  Gates: { ar: 'بوابات الدخول والجمارك', en: 'Access & customs gates', fr: 'Portails', es: 'Puertas', de: 'Tore', zh: '闸口', ru: 'Ворота', tr: 'Kapılar', it: 'Varchi', pt: 'Portões', hi: 'द्वार', ja: 'ゲート' },
  PortBoundary: { ar: 'حدود ميناء دمياط', en: 'Damietta Port boundary', fr: 'Limite du Port de Damietta', es: 'Límite del puerto de Damietta', de: 'Grenze des Hafens Damietta', zh: '达米埃塔港边界', ru: 'Граница порта Дамиетта', tr: 'Dimyat Limanı sınırı', it: 'Confine del porto di Damietta', pt: 'Limite do Porto de Damietta', hi: 'दमिएटा पोर्ट सीमा', ja: 'ダミエッタ港境界' },
  'التخزين والبضائع': { ar: 'التخزين والبضائع', en: 'Storage and cargo', fr: 'Stockage et cargaisons', es: 'Almacenamiento y carga', de: 'Lagerung und Ladung', zh: '仓储与货物', ru: 'Хранение и грузы', tr: 'Depolama ve yük', it: 'Stoccaggio e merci', pt: 'Armazenagem e carga', hi: 'भंडारण और कार्गो', ja: '保管と貨物' },
  'الحدود والتقسيمات الإدارية': { ar: 'الحدود والتقسيمات الإدارية', en: 'Boundaries and administrative divisions', fr: 'Limites et divisions administratives', es: 'Límites y divisiones administrativas', de: 'Grenzen und Verwaltungsgliederung', zh: '边界和行政分区', ru: 'Границы и административные подразделения', tr: 'Sınırlar ve idari bölümler', it: 'Confini e divisioni amministrative', pt: 'Limites e divisões administrativas', hi: 'सीमाएँ और प्रशासनिक विभाजन', ja: '境界と行政区分' },
  'المحطات والأرصفة': { ar: 'المحطات والأرصفة', en: 'Terminals and berths', fr: 'Terminaux et postes à quai', es: 'Terminales y muelles', de: 'Terminals und Liegeplätze', zh: '码头和泊位', ru: 'Терминалы и причалы', tr: 'Terminaller ve rıhtımlar', it: 'Terminal e banchine', pt: 'Terminais e berços', hi: 'टर्मिनल और बर्थ', ja: 'ターミナルとバース' },
  'النقل والحركة والمداخل': { ar: 'النقل والحركة والمداخل', en: 'Transport, movement and access', fr: 'Transport, circulation et accès', es: 'Transporte, movimiento y accesos', de: 'Transport, Verkehr und Zufahrten', zh: '运输、流线和出入口', ru: 'Транспорт, движение и доступ', tr: 'Ulaşım, hareket ve girişler', it: 'Trasporto, movimentazione e accessi', pt: 'Transporte, circulação e acessos', hi: 'परिवहन, आवाजाही और प्रवेश', ja: '輸送、動線、出入口' },
  added: { ar: 'مضاف', en: 'Added', fr: 'Ajouté', es: 'Añadido', de: 'Hinzugefügt', zh: '新增', ru: 'Добавлено', tr: 'Eklendi', it: 'Aggiunto', pt: 'Adicionado', hi: 'जोड़ा गया', ja: '追加' },
  updated: { ar: 'محدث', en: 'Updated', fr: 'Mis à jour', es: 'Actualizado', de: 'Aktualisiert', zh: '已更新', ru: 'Обновлено', tr: 'Güncellendi', it: 'Aggiornato', pt: 'Atualizado', hi: 'अपडेट किया गया', ja: '更新済み' },
  existing: { ar: 'قائم ومستمر', en: 'Existing and active', fr: 'Existant et actif', es: 'Existente y activo', de: 'Bestehend und aktiv', zh: '现有并启用', ru: 'Существующий и активный', tr: 'Mevcut ve aktif', it: 'Esistente e attivo', pt: 'Existente e ativo', hi: 'मौजूदा और सक्रिय', ja: '既存・稼働中' },
  baseline: { ar: 'بيانات الأساس', en: 'Baseline', fr: 'Référence', es: 'Línea base', de: 'Basisdaten', zh: '基线', ru: 'Базовый уровень', tr: 'Temel veri', it: 'Baseline', pt: 'Base', hi: 'आधार', ja: 'ベースライン' }
};

const dataAliases: Record<string, string> = {
  الأرصفة: 'Berths',
  البوابات: 'Gates',
  الخزانات: 'Tanks',
  'الطرق الداخلية': 'Roads',
  'المباني الإدارية والخدمية': 'AdministrativeBuildings',
  المحطات: 'Terminals',
  المخازن: 'Warehouses',
  'النطاقات الوظيفية': 'FunctionalZones',
  'حدود ميناء دمياط': 'PortBoundary',
  'خطوط السكك الحديدية': 'Railways',
  'ساحات التخزين': 'StorageYards',
  'قطع الأراضي': 'LandParcels',
  'معدات المحطات': 'TerminalEquipment',
  'مناطق الانتظار': 'ParkingAreas',
  'بيانات الأساس 2016': 'baseline',
  'قائم ومستمر من 2016': 'existing',
  'مضاف / تطوير 2026': 'added'
};

export function translateDataValue(value: unknown, locale: LocaleCode): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const key = dataAliases[String(value)] ?? String(value);
  return dataDictionary[key]?.[locale] ?? dataDictionary[key]?.en;
}
