import { makeMessages } from './_base';
import { en } from './en';

export const ja = makeMessages(en, {
  language: '言語',
  'brand.subtitle': 'ダミエッタ港の運用・開発ダッシュボード',
  'brand.title': 'ダミエッタ港 - 2016 / 2026 インタラクティブ3D運用マップ',
  'quality.label': '性能',
  'filter.reset': 'リセット',
  'filter.showAll': '全セクター表示',
  'filter.hideAll': 'すべて非表示',
  'filter.changes': '追加と改良',
  'loading.title': 'ダミエッタ港データを読み込み中...',
  'loading.errorTitle': '港湾データを読み込めません'
});
