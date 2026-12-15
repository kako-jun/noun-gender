// 性別スタイルの共通ユーティリティ
// gender は m・f・n・mf（通性）と null（de・ru の性の無い複数形だけの名詞）。mf と null は無彩色（色や画像の作り込みは #9）

export const getGenderStyle = (gender: string | null): { background: string } => {
  switch (gender) {
    case 'm':
      // 男性: 無彩色→中央から青→シアンのグラデーション
      return { background: 'linear-gradient(to right, #839496 0%, #839496 50%, #268bd2 75%, #2aa198 100%)' };
    case 'f':
      // 女性: 無彩色→中央からマゼンタ→赤のグラデーション（紫→赤の順序）
      return { background: 'linear-gradient(to right, #839496 0%, #839496 50%, #d33682 75%, #dc322f 100%)' };
    case 'n':
      // 中性: 無彩色→中央から緑→黄色のグラデーション
      return { background: 'linear-gradient(to right, #839496 0%, #839496 50%, #859900 75%, #b58900 100%)' };
    case 'mf':
      // 通性: 無彩色だけ（docs/data-model.md 10章の 92.）
      return { background: '#839496' };
    default:
      // 性の無い複数形（null）など: 無彩色
      return { background: '#657b83' };
  }
};

export const getGenderSymbol = (gender: string | null): string => {
  switch (gender) {
    case 'm': return '♂';
    case 'f': return '♀';
    case 'n': return '⚲';
    case 'mf': return '⚥';
    case null: return '';
    default: return '?';
  }
};

export const getGenderLabel = (gender: string | null): string => {
  switch (gender) {
    case 'm': return 'Masculine';
    case 'f': return 'Feminine';
    case 'n': return 'Neuter';
    case 'mf': return 'Common';
    case null: return '';
    default: return gender;
  }
};
