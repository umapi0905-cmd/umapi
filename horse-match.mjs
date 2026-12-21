// The three profiles and portraits correspond to the horses currently in the demo.
export const horses = [
  { id:'solaris', name:'ソラリス', nature:'かまってほしい甘えん坊', face:'白いラインがくっきり',
    coat:'鹿毛', color:'#975835', hint:'赤みのある茶色', story:'放牧が大好きな頑張り屋さん。競走馬時代の名前はサンシロウ。', photo:1, position:'50% 32%', extra:4 },
  { id:'dorado', name:'ドラド', nature:'クールでちょっとお茶目', face:'キリッとしたまなざし',
    coat:'黒鹿毛', color:'#472e27', hint:'黒に近い深い茶色', story:'競走馬時代の名前はレッドレビン。涼しい顔で引き手を噛みちぎることも。', photo:1, position:'50% 34%', extra:2 },
  { id:'meisa', name:'メイサ', nature:'犬みたいに人懐っこい', face:'やわらかな丸い瞳',
    coat:'栗毛', color:'#c5834d', hint:'明るい栗色', story:'おねだり上手で、ちょっぴり怖がり。きれいな栗毛もチャームポイント。', photo:1, position:'50% 36%', extra:2 }
];

export const questions = [
  {key:'nature',title:'どんな性格の子が好き？',label:'性格',weight:3},
  {key:'face',title:'どの顔に惹かれる？',label:'顔立ち',weight:3},
  {key:'coat',title:'好きな毛色は？',label:'毛色',weight:2}
];

// More than one match always beats one. Let an explicit portrait choice break a tie.
export function recommend(answers) {
  return horses.map(horse => {
    const matches=questions.filter(q=>answers[q.key]===horse.id);
    return {...horse, matches:matches.map(q=>q.label), score:matches.reduce((sum,q)=>sum+q.weight,0)};
  }).sort((a,b)=>b.score-a.score || Number(b.id===answers.face)-Number(a.id===answers.face));
}

export function matchingMedia(id, reels, posts) {
  const valid=p=>p && /^[a-f0-9-]{36}$/i.test(p.id);
  const clips=reels.filter(p=>valid(p)&&p.managed_horse===id&&p.reel_at&&p.has_video);
  const hasMedia=row=>Number(Boolean(row.has_photo||row.has_video));
  const feed=posts.filter(p=>valid(p)&&(p.horse_ids||[p.horse_id]).includes(id))
    .sort((a,b)=>hasMedia(b)-hasMedia(a));
  return {reels:clips,posts:feed};
}
