const titles = [
  "Blue ridges", "Amber cliffs", "Coastal fog", "Last light",
  "First flight", "Red arch", "Jade falls", "Cherry hill",
  "Trade winds", "Dune sea", "Polar lights", "Stargazer",
];
export const journalSpreads = titles.length / 2;

function inkNoise(seed:number) {
  return () => {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

// Print the paper grain once per book instead of painting tens of thousands
// of individual speckles on the frame when a new sheet first appears.
export function journalPaper() {
  const tile=document.createElement("canvas");
  tile.width=tile.height=256;
  const c=tile.getContext("2d")!;
  const random=inkNoise(715);
  c.globalAlpha=.086;
  for(const ink of ["#4b2220","#fff8cf"]) {
    c.fillStyle=ink;
    for(let i=0;i<1100;i++) c.fillRect(random()*256,random()*256,1+random()*3,1+random());
  }
  return c.createPattern(tile,"repeat")!;
}

// All contours and silhouettes are seeded by the folio so a saved angle
// reopens on the same artwork. Keep the original ink and paper on every leaf.
export function journalPrint(page: number, paper:CanvasPattern) {
  const canvas=document.createElement("canvas");
  canvas.width=768;
  canvas.height=1024;
  const c=canvas.getContext("2d")!;
  const random=inkNoise(page*103);
  const blue=page===1, cliffs=page===2, coast=page===3, sunset=page===4;
  const balloons=page===5, arch=page===6, falls=page===7, temple=page===8;
  const sails=page===9, desert=page===10, aurora=page===11, stars=page===12;
  const ink=page%2 ? "#123b49" : "#502e36";
  const brass="#b08143";
  const sky=blue ? ["#337f9c","#9bd0cb","#fff0c1"] :
    cliffs ? ["#ea7842","#fbb66c","#ffdf99"] :
    coast ? ["#122b55","#5b94aa","#f4d2ad"] :
    balloons ? ["#297693","#a1dcd9","#ffdf9a"] :
    arch ? ["#535584","#e78570","#ffe4aa"] :
    falls ? ["#397877","#8bc9ac","#fff1ac"] :
    temple ? ["#a86689","#f2ad9b","#ffe0ab"] :
    sails ? ["#136694","#72c7cf","#fff0bd"] :
    desert ? ["#993d51","#f89052","#ffe099"] :
    aurora ? ["#122047","#10586b","#9ce2bc"] :
    stars ? ["#141534","#52407c","#ed9893"] :
    ["#8e3b5d","#f38360","#ffdb8a"];
  const ridges=blue ? ["#94c4bc","#638f9d","#30667a","#155064","#103543"] :
    cliffs ? ["#df7140","#b24931","#83343a","#492736","#261f30"] :
    coast||sails ? ["#90b8b9","#6294a4","#376680","#1d4561","#142845"] :
    balloons ? ["#d69862","#ad684b","#80734c","#325354","#15374a"] :
    arch||desert ? ["#e68a48","#bf5339","#863241","#502636","#301f32"] :
    falls ? ["#76b699","#459583","#196467","#114957","#0c303e"] :
    temple ? ["#cc8081","#985673","#6c4064","#3e3051","#271e38"] :
    aurora ? ["#75a8ba","#427597","#224164","#bfdedb","#112941"] :
    stars ? ["#af7595","#734771","#48305b","#281f42","#15172c"] :
    ["#dc6c56","#ab4850","#733750","#432747","#241d39"];
  function rect(x:number,y:number,w:number,h:number,fill:string|CanvasGradient) {
    c.fillStyle=fill;
    c.fillRect(x,y,w,h);
  }
  function disc(x:number,y:number,r:number,color:string) {
    c.fillStyle=color;
    c.beginPath();
    c.arc(x,y,r,0,2*Math.PI);
    c.fill();
  }
  function shape(coords:number[],color:string) {
    c.fillStyle=color;
    c.beginPath();
    for (let i=0;i<coords.length;i+=2) c.lineTo(coords[i],coords[i+1]);
    c.fill();
  }
  function pine(x:number,y:number,h:number,color:string) {
    rect(x-h*.018,y-h*.79,h*.036,h*.79,color);
    for(let k=0;k<5;k++){
      const w=h*(.093+.023*k),t=y-h*(1-.14*k);
      shape([x,t,x+w,t+.32*h,x,t+.27*h,x-w,t+.32*h],color);
    }
  }

  // Print in the two-sided shader's UV orientation. A resting page reads
  // the same sheet through a horizontal texture transform.
  c.translate(768,0); c.scale(-1,1);
  rect(0,0,768,1024,"#fff3d8");
  const grain=c.createLinearGradient(0,0,768,0);
  const left=page%2===1;
  grain.addColorStop(0,left?"#d7b684":"#9f805b");
  grain.addColorStop(.035,left?"#fbefd4":"#d2b78c");
  grain.addColorStop(.15,"#fff5db");
  grain.addColorStop(.88,"#fff3d6");
  grain.addColorStop(.96,left?"#debf8f":"#faebce");
  grain.addColorStop(1,left?"#a58663":"#ceab74");
  rect(0,0,768,1024,grain);
  c.save();
  c.beginPath();
  c.rect(60,116,648,637);
  c.clip();
  const grad=c.createLinearGradient(0,116,0,557);
  grad.addColorStop(0,sky[0]);
  grad.addColorStop(.66,sky[1]);
  grad.addColorStop(1,sky[2]);
  rect(58,110,660,658,grad);
  const sx=blue?256:cliffs?473:coast?508:arch?321:temple?224:desert?518:sails?243:328;
  const sy=coast?246:sunset?368:arch?390:312;
  const night=aurora||stars;
  if (aurora) {
    for(let x=55;x<718;x+=2) {
      const y=290+52*Math.sin(x*.013)+83*Math.cos(x*.006)+14*random();
      const light=c.createLinearGradient(x,y-214,x,y+20);
      light.addColorStop(0,"#22bfb000");
      light.addColorStop(.83,"#46e9c189");
      light.addColorStop(.91,"#a2ffc1d9");
      light.addColorStop(1,"#69fcc600");
      rect(x,y-214,2,234,light);
    }
  }
  if (stars) {
    for(let i=0;i<1600;i++) {
      const x=random()*675+49;
      disc(x,546-x*.67+102*(random()+random()+random()-1.5),random()*2,"#f9d6ba79");
    }
    shape([157,350,458,168,167,349],"#fff4cc");
    disc(159,350,4,"#fff5d1");
  }
  for(let i=0;i<(night?350:95);i++) {
    const x=56+random()*660,y=118+random()*(night?340:280);
    if(coast||night) disc(x,y,.7+random()*1.6,"#f5ead5");
    else rect(x,y,8+random()*60,1+random()*2,"#fff6c42a");
  }
  if (!night) disc(sx,sy,coast?55:cliffs?105:96,coast?"#fff9ca":"#ffedac");
  if (coast) disc(sx-21,sy-15,53,"#3c6182");
  for(let i=0;i<36&&!night;i++) {
    const x=60+random()*648,y=236+random()*176;
    rect(x,y,12+random()*125,1+random()*4,"#fff0c879");
  }
  for(let i=0;i<4&&!night&&!balloons;i++){
    const x=(blue?480:210)+random()*89, y=216+random()*108;
    c.beginPath();
    c.moveTo(x-15,y-3);
    c.quadraticCurveTo(x-6,y-3,x,y+5);
    c.quadraticCurveTo(x+6,y-3,x+15,y-5);
    c.lineWidth=3; c.strokeStyle=ink; c.stroke();
  }
  for(let k=0;k<4;k++) {
    const coords=[0,810];
    let drift=0;
    for(let x=0;x<=780;x+=4) {
      drift=.84*drift+(random()-.5)*8;
      const fold=cliffs?Math.round(Math.sin(x*.015+k*1.8)*1.3)*32:35*Math.sin(x*.016+k*1.47);
      const y=432+58*k+fold+33*Math.sin(x*.006+page+k*1.1)+drift;
      coords.push(x,y);
    }
    coords.push(780,810);
    shape(coords,ridges[k]);
    if (blue && k===1) {
      shape([82,522,186,401,242,440,371,291,540,474,595,408,720,535,704,575,77,550],ridges[2]);
      shape([233,452,371,291,517,453,408,385,418,423,344,364,313,416,300,396],"#f6eaca");
      shape([372,299,409,396,415,420,370,385,334,476,348,391,312,421],"#a3c8c3");
    }
  }
  if (cliffs) {
    for(const [x,y,w,h] of [[78,284,112,340],[186,376,66,180],[549,355,91,234],[648,257,73,335]]) {
      shape([x-42,y+h,x+12,y+35,x+29,y,x+w-16,y,x+w,y+24,x+w+22,y+h],ridges[2]);
      shape([x+26,y,x+w-16,y,x+w-31,y+h*.64,x+w+9,y+h,x-17,y+h],ridges[1]);
      for (let j=0;j<10;j++) rect(x+24,y+random()*h,w*.48,3,"#f89c5a74");
    }
  }
  const sea=coast||sunset||sails||falls;
  if (sea) {
    rect(55,518,665,247,sunset?"#d45b57":falls?"#319d93":sails?"#107698":"#397f94");
    for(let i=0;i<340;i++) {
      const y=518+random()*246,x=52+random()*650;
      const bright=Math.abs(x-sx)<25+random()*(y-498)*.52;
      rect(x,y,5+random()*67,1+random()*4,bright?"#ffd999ce":"#ffe3ad42");
    }
  } else if (blue||cliffs||balloons) {
    c.beginPath();
    c.moveTo(339,531);
    c.bezierCurveTo(765,628,123,607,569,760);
    c.lineTo(314,770);
    c.bezierCurveTo(145,612,663,616,339,531);
    c.fillStyle=blue?"#79c7be":"#ffba6e"; c.fill();
  }
  if (balloons) {
    for (const [x,y,r] of [[225,395,40],[344,343,25],[506,299,108]]) {
      rect(x-r*.1,y+r*1.37,r*.2,r*.2,"#572e34");
      for(const w of [1,.69,.3]) {
        const u=w*r;
        c.beginPath();
        c.moveTo(x-u*.14,y+r*1.33);
        c.bezierCurveTo(x-u*.27,y+r,x-u*1.11,y+r*.57,x-u,y-r*.16);
        c.bezierCurveTo(x-u,y-r*.6,x-u*.6,y-r,x,y-r);
        c.bezierCurveTo(x+u*.6,y-r,x+u,y-r*.6,x+u,y-r*.16);
        c.bezierCurveTo(x+u*1.11,y+r*.57,x+u*.27,y+r,x+u*.14,y+r*1.33);
        c.fillStyle=w===.69?"#ffe4a2":w===1?"#a73535":"#e75430"; c.fill();
      }
    }
  }
  if (arch) {
    shape([65,695,101,425,142,259,223,212,442,190,544,240,633,484,721,698,
      498,698,480,415,429,346,320,312,229,368,207,642],ridges[2]);
    shape([80,572,142,259,223,212,442,190,544,240,601,426,478,292,308,275,183,322,153,468],"#e47b49");
    shape([422,344,489,360,560,709,484,671,476,413],ridges[3]);
    for(let i=0;i<30;i++) rect(215+random()*234,217+random()*51,8+random()*59,3,"#ffb16288");
  }
  if (falls) {
    shape([49,644,98,316,176,285,242,360,505,357,607,230,725,188,713,642,538,604,418,555,189,629],ridges[3]);
    for(let i=0;i<95;i++) {
      const x=233+random()*245,y=353+random()*14;
      const end=2*(x-360)*random()*.16;
      shape([x,y,x+16,y,x+end+21,603,x+end,609],["#86d9c4","#ecf3dc","#bde7d7"][i%3]);
      disc(x+end,598+random()*30,7+random()*38,"#eef4dfaa");
    }
    for(let j=0;j<22;j++) pine(580+random()*151,312+random()*67,70+random()*123,ridges[3]);
  }
  if (temple) {
    const x=464;
    rect(x-4,167,8,224,ridges[4]);
    for(let j=0;j<5;j++){
      const y=282+j*68,w=93+13*j;
      rect(x-w*.52,y,w*1.04,75,"#9d3542");
      for(let i=-2;i<=2;i++) rect(x+i*w*.18-5,y+17,10,31,"#ffbc66");
      shape([x-w,y-16,x-w*.76,y-11,x,y-64,x+w*.76,y-11,x+w,y-16,x+w*.75,y+8,x-w*.75,y+8],ridges[4]);
    }
    for(let j=0;j<82;j++) disc(65+random()*161,436+random()*156,13+random()*47,j%3?"#da7182":"#f6aaa4");
  }
  if (sails) {
    shape([236,576,574,568,522,620,301,620],ridges[4]);
    rect(418,203,8,375,ridges[4]);
    shape([425,207,536,226,425,242],"#ca4734");
    shape([410,239,410,549,197,549,302,422],"#fff3cf");
    shape([437,265,592,536,437,546],"#f5c98c");
    shape([407,551,296,551,374,418],"#e6b782");
    rect(289,589,234,6,"#df8447");
  }
  if (desert) {
    for(const [x,y,h] of [[534,405,144],[330,286,280]]) {
      shape([x-h*.95,y+h,x,y,x+h,y+h],"#ffbd5d");
      shape([x+h*.18,y+h,x,y,x+h,y+h],ridges[2]);
    }
    shape([48,678,106,584,563,546,735,452,715,710,77,766],"#e77940");
    shape([81,731,464,619,711,584,718,764,78,780],ridges[2]);
  }
  if(aurora) {
    rect(274,515,205,97,"#652f34");
    shape([247,529,370,428,508,529],ridges[4]);
    shape([238,530,370,405,516,530,481,525,370,444,272,534],"#fff5da");
    for(const x of [298,414]) rect(x,548,37,39,"#ffbf56");
    for(let j=0;j<7;j++) disc(428+j*12,421-j*13,10+j*2,"#fff5da50");
  }
  if(stars) {
    disc(462,482,125,ridges[4]);
    disc(432,482,92,"#b28177");
    rect(331,478,267,132,ridges[4]);
    for(let i=0;i<6;i++) rect(350+i*42,502,16,31,"#edaf6d");
    shape([421,413,277,272,320,238,461,380],ridges[4]);
    shape([299,288,276,262,321,222,346,248],ridges[4]);
    rect(314,463,293,18,"#754766");
  }
  for(const side of [-1,1]) {
    c.save();
    if(side>0) {c.translate(768,0);c.scale(-1,1);}
    shape([33,501,167,630,228,684,377,762,23,762],ridges[4]);
    for(let i=0;i<42&&!desert;i++) {
      const x=42+random()*269;
      const y=515+x*.75;
      if (!cliffs && !arch && !sails && !(coast && side<0)) pine(x,y,22+random()*(142-x*.36),ridges[4]);
      else rect(x,y-35,22,58,ridges[4]);
    }
    c.restore();
  }
  if(coast) {
    shape([43,545,236,521,325,680,53,717],ink);
    shape([132,547,153,378,195,378,214,547],"#fceaca");
    shape([141,464,204,443,207,474,137,493],"#cc5547");
    rect(139,360,72,22,ink); rect(153,322,42,38,"#f8b76d");
    shape([134,322,175,284,213,322],ink);
    shape([174,342,664,263,654,373],"#ffecad52");
    disc(174,341,14,"#fffade");
  }
  c.restore();
  c.strokeStyle=brass;
  c.lineWidth=2;
  c.strokeRect(53,109,662,651);
  c.fillStyle=ink;
  c.textAlign="center";
  c.font="bold 28px Georgia,serif";
  c.fillText("FIELD JOURNAL    /    "+String(page).padStart(2,"0"),384,77);
  c.font="italic 68px Georgia,serif";
  c.fillText(titles[page-1],384,862);
  rect(107,921,221,2,brass);
  rect(440,921,221,2,brass);
  shape([351,937,375,905,385,916,399,895,419,937],ink);
  c.fillStyle=paper;
  c.fillRect(0,0,768,1024);
  return canvas;
}
