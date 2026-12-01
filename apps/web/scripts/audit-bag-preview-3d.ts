import assert from "node:assert/strict";
import { calculateBagPatternPlan, draftFromFinishedSize, type BagClosure } from "../src/lib/sewing/bag-pattern";
import { calculateBoxyBagPlan, draftFromFinishedBoxyBag } from "../src/lib/sewing/boxy-bag";
import { bodyPoint, bottomGeometry, getBagModel, roofUv, surfaceGeometry, floorGeometry, handleGeometry, zipperDropGeometry } from "../src/components/app/bag-preview/model-geometry";

const options={handleMaterial:"webbing" as const,handleDrop:8,handleWidth:1.25,handleInset:3.5,handleAttachmentDepth:3,sideZipperLength:8,sideZipperSide:"right" as const,zipperGap:.25,recessDepth:1.5,recessEndGap:.5,recessEndStyle:"boxed" as const,recessNotch:.75};
let checks=0;
const sizes=[{baseWidth:14,height:12,depth:4},{baseWidth:6,height:4,depth:2},{baseWidth:24,height:8,depth:10},{baseWidth:8,height:22,depth:3}];
for(const size of sizes)for(const closure of ["open-tote","top-zipper","side-zipper","zipper-gusset","recessed-zipper"] as BagClosure[])for(const boxy of [false,true]) {
  const plan=boxy?calculateBoxyBagPlan(draftFromFinishedBoxyBag({length:size.baseWidth,width:size.depth,height:size.height,seamAllowance:.25})):calculateBagPatternPlan(draftFromFinishedSize({...size,seamAllowance:.25}));
  const original=JSON.stringify(plan);
  const model=getBagModel(plan,boxy?"four-corner-boxy":"two-panel-tote",closure,options);
  assert.equal(model.width,size.baseWidth);assert.equal(model.depth,size.depth);assert.equal(model.height,size.height);checks+=3;
  const geometries=[surfaceGeometry(model,plan,"front"),surfaceGeometry(model,plan,"back"),surfaceGeometry(model,plan,"front",true),floorGeometry(model),floorGeometry(model,true),zipperDropGeometry(model,1).geometry,zipperDropGeometry(model,-1).geometry,handleGeometry(model,options,1),handleGeometry(model,options,-1)];
  for(const geometry of geometries) {
    for(const name of ["position","normal","uv"]){assert([...geometry.getAttribute(name).array].every(Number.isFinite),`${name} must stay finite`);checks++;}
    assert(geometry.index&&geometry.index.count>0);checks++;
    geometry.dispose();
  }
  assert.equal(JSON.stringify(plan),original,"Rendering must never mutate pattern calculations");checks++;
  // Inside and outside floors face opposite directions.
  const exterior=floorGeometry(model),interior=floorGeometry(model,true);
  assert(exterior.getAttribute("normal").getY(0)<0);assert(interior.getAttribute("normal").getY(0)>0);checks+=2;
  exterior.dispose();interior.dispose();
}

// A bag is folded from flat cloth, so every part must show its fabric at true size, and folds must line up.
for(const size of sizes.filter(size=>size.baseWidth>6))for(const kind of ["tote","top","halfway"] as const) {
  const boxy=kind!=="tote";
  const plan=boxy?calculateBoxyBagPlan(draftFromFinishedBoxyBag({length:size.baseWidth,width:size.depth,height:size.height,seamAllowance:.25,boxyZipper:kind}),kind):calculateBagPatternPlan(draftFromFinishedSize({...size,seamAllowance:.25}));
  const model=getBagModel(plan,boxy?"four-corner-boxy":"two-panel-tote",boxy?"top-zipper":"open-tote",options,{structure:"foam-standing"});
  const raw=(uv:ArrayLike<number>,i=0)=>[uv[i*2]*plan.boundingCutWidth,(1-uv[i*2+1])*plan.cutHeight];
  for(const face of ["front","back"] as const) {
    for(const geometry of [surfaceGeometry(model,plan,face),bottomGeometry(model,plan,face)]) {
      const at=geometry.getAttribute("position"),uv=geometry.getAttribute("uv").array,index=geometry.index!;
      let cloth=0,shown=0;
      for(let i=0;i<index.count;i+=3) {
        const [a,b,c]=[0,1,2].map(k=>index.getX(i+k));
        const p=[a,b,c].map(k=>[at.getX(k),at.getY(k),at.getZ(k)]),q=[a,b,c].map(k=>raw(uv,k));
        const e=[0,1,2].map(k=>p[1][k]-p[0][k]),f=[0,1,2].map(k=>p[2][k]-p[0][k]);
        shown+=Math.hypot(e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0])/2;
        const turn=((q[1][0]-q[0][0])*(q[2][1]-q[0][1])-(q[1][1]-q[0][1])*(q[2][0]-q[0][0]))/2;
        assert(turn<=1e-6,`${kind} ${face}: no fabric may be shown mirrored`);
        cloth-=turn;
        for(const [x,y] of q) assert(x>-.01&&x<plan.boundingCutWidth+.01&&y>-.01&&y<plan.cutHeight+.01,`${kind} ${face}: fabric must come from the panel`);
        checks+=2;
      }
      assert(Math.abs(shown/cloth-1)<.06,`${kind} ${face}: fabric shown at ${(shown/cloth).toFixed(3)} of its real size`);checks++;
      geometry.dispose();
    }
    // Where the side meets the roof and the underside, both must show the same spot of the panel.
    const side=surfaceGeometry(model,plan,face),at=side.getAttribute("position"),uv=side.getAttribute("uv").array;
    for(let i=0;i<at.count;i++) {
      const [x,y,z]=[at.getX(i),at.getY(i),at.getZ(i)];
      if(Math.abs(x)>model.width/2-.5||Math.abs(z)<model.depth/2-.2) continue;
      const here=raw(uv,i),sign=face==="front"?1:-1;
      if(boxy&&y>model.height-1e-6){const there=raw(roofUv(model,plan,face,x,z));assert(Math.hypot(here[0]-there[0],here[1]-there[1])<.3,`${kind} ${face}: the top must carry on from the side`);checks++;}
      if(y<1e-6){const along=plan.seamAllowance+plan.cornerCut+model.width/2+sign*x;assert(Math.abs(here[0]-along)<.3,`${kind} ${face}: the bottom must carry on from the side`);checks++;}
    }
    if(kind==="halfway") {
      // The end is the top folded down: straight down from the top edge, the same distance from the zipper.
      const corner=bodyPoint(model,0,1),top=raw(roofUv(model,plan,face,(face==="front"?1:-1)*-model.width/2,model.depth/4));
      assert(Math.abs(top[0]-(plan.seamAllowance+plan.cornerCut))<1e-6&&Math.abs(corner.y-model.height)<1e-6);
      let found=0;
      for(let i=0;i<at.count;i++) {
        if(Math.abs(Math.abs(at.getX(i))-model.width/2)>.12||Math.abs(at.getZ(i))>model.depth/2-.4) continue;
        const [rawX,rawY]=raw(uv,i),out=Math.min(rawX,plan.cutWidth-rawX),fromZipper=Math.min(rawY,plan.cutHeight-rawY)-plan.seamAllowance;
        assert(Math.abs(out-plan.seamAllowance-Math.abs(at.getY(i)-model.height/2))<.02,"an end must reach its seam halfway up");
        assert(Math.abs(fromZipper-Math.abs(at.getZ(i)))<.25,"an end must line up with the top above it");found++;checks+=2;
      }
      assert(found>100);checks+=2;
    }
    side.dispose();
  }
}
console.log(`${checks} 3D geometry checks passed across ${sizes.length*5*2} tote / boxy / closure combinations`);
