package dev.capnolithyl.mikan.launcher;

import android.content.Context;
import android.graphics.drawable.Drawable;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import java.util.ArrayList;
import java.util.List;

/** The artwork is the coordinate space, not a wallpaper beneath a grid.
 * All anchors are measured on the approved 864x1536 blank Home illustration.
 * Uniform contain scaling applies to both art and anchors. */
final class ArtworkHomeLayout extends ViewGroup {
    private static final int REF_W=864,REF_H=1536;
    private final ImageView image;
    private final View header;
    private final android.graphics.Paint marginPaint=new android.graphics.Paint();
    private final int imageW,imageH;
    private final List<Anchor> anchors=new ArrayList<>();
    private int insetL,insetT,insetR,insetB,artX,artY,artW,artH,headerH;
    private static final class Anchor {
        final View view;final int x1,y1,x2,y2;
        Anchor(View v,int x1,int y1,int x2,int y2){view=v;this.x1=x1;this.y1=y1;this.x2=x2;this.y2=y2;}
    }
    ArtworkHomeLayout(Context c,Drawable art,View header){
        super(c);this.header=header;imageW=Math.max(1,art.getIntrinsicWidth());imageH=Math.max(1,art.getIntrinsicHeight());setBackgroundColor(0xff261913);
        setWillNotDraw(false);
        image=new ImageView(c);image.setImageDrawable(art);image.setScaleType(ImageView.ScaleType.FIT_XY);
        image.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);addView(image,new LayoutParams(-1,-1));addView(header,new LayoutParams(-1,-2));
    }
    void safeInsets(int l,int t,int r,int b){
        if(l==insetL&&t==insetT&&r==insetR&&b==insetB)return;
        insetL=l;insetT=t;insetR=r;insetB=b;requestLayout();
    }
    void anchor(View v,int x1,int y1,int x2,int y2){
        anchors.add(new Anchor(v,x1,y1,x2,y2));addView(v,new LayoutParams(-2,-2));
    }
    private int dp(float v){return Math.round(v*getResources().getDisplayMetrics().density);}
    private int x(int x){return Math.round(x*artW/(float)REF_W);}
    private int y(int y){return Math.round(y*artH/(float)REF_H);}
    private void exact(View v,int w,int h){v.measure(MeasureSpec.makeMeasureSpec(Math.max(0,w),MeasureSpec.EXACTLY),MeasureSpec.makeMeasureSpec(Math.max(0,h),MeasureSpec.EXACTLY));}
    @Override protected void onMeasure(int ws,int hs){
        int w=MeasureSpec.getSize(ws),h=MeasureSpec.getSize(hs);
        int safeW=Math.max(0,w-insetL-insetR),safeH=Math.max(0,h-insetT-insetB);
        headerH=Math.min(dp(44),safeH);
        exact(header,Math.max(0,safeW-dp(20)),headerH);
        int available=Math.max(0,safeH-headerH);
        float scale=Math.min(safeW/(float)imageW,available/(float)imageH);
        artW=Math.round(imageW*scale);artH=Math.round(imageH*scale);
        artX=insetL+(safeW-artW)/2;artY=insetT+headerH+(available-artH)/2;
        exact(image,artW,artH);
        for(Anchor a:anchors)if(a.view.getVisibility()!=GONE)exact(a.view,x(a.x2)-x(a.x1),y(a.y2)-y(a.y1));
        setMeasuredDimension(w,h);
    }
    @Override protected void onDraw(android.graphics.Canvas canvas){
        super.onDraw(canvas);
        if(artH<=0)return;
        marginPaint.setShader(new android.graphics.LinearGradient(0,0,0,Math.max(1,artY),new int[]{0xff241710,0xff362218},null,android.graphics.Shader.TileMode.CLAMP));
        canvas.drawRect(0,0,getWidth(),artY,marginPaint);
        marginPaint.setShader(new android.graphics.LinearGradient(0,artY+artH,0,Math.max(artY+artH+1,getHeight()),new int[]{0xff362218,0xff241710},null,android.graphics.Shader.TileMode.CLAMP));
        canvas.drawRect(0,artY+artH,getWidth(),getHeight(),marginPaint);marginPaint.setShader(null);
    }
    @Override protected void onLayout(boolean changed,int l,int t,int r,int b){
        image.layout(artX,artY,artX+artW,artY+artH);
        header.layout(insetL+dp(10),insetT,insetL+dp(10)+header.getMeasuredWidth(),insetT+headerH);
        for(Anchor a:anchors)if(a.view.getVisibility()!=GONE)a.view.layout(artX+x(a.x1),artY+y(a.y1),artX+x(a.x2),artY+y(a.y2));
    }
}
