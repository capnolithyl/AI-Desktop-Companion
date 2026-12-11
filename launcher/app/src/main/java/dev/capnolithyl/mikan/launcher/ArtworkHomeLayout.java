package dev.capnolithyl.mikan.launcher;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.FrameLayout;
import java.util.ArrayList;
import java.util.List;

/** The artwork is the coordinate space, not a wallpaper beneath a grid.
 * All anchors are measured on the approved 864x1536 blank Home illustration.
 * Uniform contain scaling applies to both art and anchors. */
final class ArtworkHomeLayout extends ViewGroup {
    private static final int REF_W=864;
    private final ImageView image;
    private final FrameLayout roomViewport;
    private final SceneLayer roomLayer;
    private final View header;
    private HouseFooter footer;private int footerLeft,footerTop;
    private final Paint marginPaint=new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Bitmap headerTexture;
    private final View edgeFade,bottomFade;
    private final boolean tall,briefingRoom,wideKitchen;
    private int kitchenShift;
    private static final int KITCHEN_BOARD_TOP=390,KITCHEN_BOARD_BOTTOM=1080,KITCHEN_CABINET_TOP=1590;
    private final RectF textureBounds=new RectF();
    private Shader topScrim,bottomScrim;
    private int previousHeight=-1,previousArtY=-1,previousArtBottom=-1;
    private final int imageW,imageH;
    private final List<Anchor> anchors=new ArrayList<>();
    private int insetL,insetT,insetR,insetB,artX,artY,artW,artH,headerH;
    private static final class Anchor {
        final View view;final int x1,y1,x2,y2;final boolean wrap;
        Anchor(View v,int x1,int y1,int x2,int y2,boolean wrap){view=v;this.x1=x1;this.y1=y1;this.x2=x2;this.y2=y2;this.wrap=wrap;}
    }
    ArtworkHomeLayout(Context c,Drawable art,View header){this(c,art,header,false);}
    ArtworkHomeLayout(Context c,Drawable art,View header,boolean briefingRoom){this(c,art,header,briefingRoom,false);}
    ArtworkHomeLayout(Context c,Drawable art,View header,boolean briefingRoom,boolean wideKitchen){
        super(c);this.briefingRoom=briefingRoom;this.wideKitchen=wideKitchen;this.header=header;imageW=Math.max(1,art.getIntrinsicWidth());imageH=Math.max(1,art.getIntrinsicHeight());setBackgroundColor(0xff261913);
        tall=HouseArtworkProfile.isTall(imageW,imageH);
        roomViewport=new FrameLayout(c);roomViewport.setClipChildren(true);roomViewport.setClipToPadding(true);
        roomLayer=new SceneLayer(c);roomViewport.addView(roomLayer,new FrameLayout.LayoutParams(-1,-1));
        addView(roomViewport,new LayoutParams(-1,-1));
        image=new ImageView(c){
            @Override protected void onDraw(Canvas canvas){
                if(!ArtworkHomeLayout.this.wideKitchen||kitchenShift<=0){super.onDraw(canvas);return;}
                int[] cuts={0,KITCHEN_BOARD_TOP,KITCHEN_BOARD_BOTTOM,KITCHEN_CABINET_TOP,1849};
                for(int i=0;i<cuts.length-1;i++){
                    int srcTop=rawY(cuts[i]),srcBottom=rawY(cuts[i+1]);
                    int dstTop=y(cuts[i]),dstBottom=y(cuts[i+1]);
                    if(srcBottom<=srcTop||dstBottom<=dstTop)continue;
                    canvas.save();canvas.clipRect(0,dstTop,getWidth(),dstBottom);
                    canvas.translate(0,dstTop);canvas.scale(1,(dstBottom-dstTop)/(float)(srcBottom-srcTop));canvas.translate(0,-srcTop);
                    super.onDraw(canvas);canvas.restore();
                }
            }
        };image.setImageDrawable(art);image.setScaleType(ImageView.ScaleType.FIT_XY);
        image.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);roomLayer.addView(image,new LayoutParams(-1,-1));
        headerTexture=tall?null:blurredTop(art);
        edgeFade=new View(c);edgeFade.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        edgeFade.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,tall?new int[]{0xb924160e,0x7624160e,0x0024160e}:new int[]{0x4424160e,0x0024160e}));
        roomLayer.addView(edgeFade,new LayoutParams(-1,-2));
        bottomFade=new View(c);bottomFade.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        bottomFade.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0x0024160e,0xa024160e}));
        bottomFade.setVisibility(tall?VISIBLE:GONE);roomLayer.addView(bottomFade,new LayoutParams(-1,-2));
        addView(header,new LayoutParams(-1,-2));
    }
    /** One tiny, blurred sample of the room's top edge. Mirroring that sample
     * into the unused chrome extends the same artwork without moving anchors,
     * extra full-resolution bitmaps, or a live blur/render-effect dependency. */
    private static Bitmap blurredTop(Drawable art){
        if(!(art instanceof BitmapDrawable))return null;
        Bitmap source=((BitmapDrawable)art).getBitmap();
        if(source==null||source.isRecycled()||source.getWidth()<1||source.getHeight()<1)return null;
        final int w=96,h=32,radius=3;
        Bitmap result=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        Paint filter=new Paint(Paint.FILTER_BITMAP_FLAG);
        int crop=Math.max(1,Math.min(source.getHeight(),Math.round(source.getHeight()*.16f)));
        new Canvas(result).drawBitmap(source,new Rect(0,0,source.getWidth(),crop),new Rect(0,0,w,h),filter);
        int[] pixels=new int[w*h],temp=new int[w*h];
        result.getPixels(pixels,0,w,0,0,w,h);
        // Two separable box-filter passes, bounded to a 3,072-pixel image.
        for(int pass=0;pass<2;pass++){
            for(int y=0;y<h;y++)for(int x=0;x<w;x++){
                int red=0,green=0,blue=0,alpha=0;
                for(int k=-radius;k<=radius;k++){int c=pixels[y*w+Math.max(0,Math.min(w-1,x+k))];alpha+=c>>>24;red+=(c>>>16)&255;green+=(c>>>8)&255;blue+=c&255;}
                int n=2*radius+1;temp[y*w+x]=((alpha/n)<<24)|((red/n)<<16)|((green/n)<<8)|(blue/n);
            }
            for(int y=0;y<h;y++)for(int x=0;x<w;x++){
                int red=0,green=0,blue=0,alpha=0;
                for(int k=-radius;k<=radius;k++){int c=temp[Math.max(0,Math.min(h-1,y+k))*w+x];alpha+=c>>>24;red+=(c>>>16)&255;green+=(c>>>8)&255;blue+=c&255;}
                int n=2*radius+1;pixels[y*w+x]=((alpha/n)<<24)|((red/n)<<16)|((green/n)<<8)|(blue/n);
            }
        }
        result.setPixels(pixels,0,w,0,0,w,h);return result;
    }
    void safeInsets(int l,int t,int r,int b){
        if(l==insetL&&t==insetT&&r==insetR&&b==insetB)return;
        insetL=l;insetT=t;insetR=r;insetB=b;requestLayout();
    }
    FrameLayout motionViewport(){return roomViewport;}
    View motionContent(){return roomLayer;}
    void sharedFooter(HouseFooter view){footer=view;addView(view,new LayoutParams(-2,-2));}
    void anchor(View v,int x1,int y1,int x2,int y2){
        anchors.add(new Anchor(v,x1,y1,x2,y2,false));roomLayer.addView(v,new LayoutParams(-2,-2));
    }
    void anchorWrap(View v,int x1,int y1,int x2,int y2){
        anchors.add(new Anchor(v,x1,y1,x2,y2,true));roomLayer.addView(v,new LayoutParams(-2,-2));
    }
    private int dp(float v){return Math.round(v*getResources().getDisplayMetrics().density);}
    private int x(int x){return Math.round(x*artW/(briefingRoom?832f:REF_W));}
    private int rawY(int y){return Math.round((briefingRoom?y/1849f:HouseArtworkProfile.y(y,tall))*artH);}
    private int y(int y){
        int base=rawY(y);if(!wideKitchen||kitchenShift==0)return base;
        float fraction=y<=KITCHEN_BOARD_TOP?0f:y<KITCHEN_BOARD_BOTTOM?(y-KITCHEN_BOARD_TOP)/(float)(KITCHEN_BOARD_BOTTOM-KITCHEN_BOARD_TOP):y<=KITCHEN_CABINET_TOP?1f:Math.max(0f,(1849-y)/(float)(1849-KITCHEN_CABINET_TOP));
        return base-Math.round(kitchenShift*fraction);
    }
    private void exact(View v,int w,int h){v.measure(MeasureSpec.makeMeasureSpec(Math.max(0,w),MeasureSpec.EXACTLY),MeasureSpec.makeMeasureSpec(Math.max(0,h),MeasureSpec.EXACTLY));}
    @Override protected void onMeasure(int ws,int hs){
        int w=MeasureSpec.getSize(ws),h=MeasureSpec.getSize(hs);
        int safeW=Math.max(0,w-insetL-insetR),safeH=Math.max(0,h-insetT-insetB);
        headerH=Math.min(dp(44),safeH);
        exact(header,Math.max(0,safeW-dp(20)),headerH);
        // Extended art reserves its own decorative space for system bars and
        // launcher header, so the image can occupy the entire window height.
        int available=tall?h:Math.max(0,safeH-headerH);
        float scale=Math.min(safeW/(float)imageW,available/(float)imageH);
        artW=Math.round(imageW*scale);artH=Math.round(imageH*scale);
        artX=insetL+(safeW-artW)/2;artY=tall?(h-artH)/2:insetT+headerH+(available-artH)/2;
        kitchenShift=0;
        if(footer!=null){
            int fw=Math.max(0,safeW-dp(32));
            int fh=Math.min(Math.round(fw*HouseFooter.HEIGHT/(float)HouseFooter.WIDTH),Math.max(0,safeH-headerH));
            footerLeft=insetL+(safeW-fw)/2;footerTop=Math.max(insetT+headerH,h-insetB-dp(26)-fh);
            exact(footer,fw,fh);
            if(wideKitchen){
                int needed=Math.max(0,artY+rawY(1572)-footerTop+dp(5));
                int cap=Math.round((rawY(KITCHEN_BOARD_BOTTOM)-rawY(KITCHEN_BOARD_TOP))*.33f);
                kitchenShift=Math.min(needed,cap);
            }
        }
        image.invalidate();roomLayer.forceLayout();roomViewport.forceLayout();exact(roomViewport,w,h);
        setMeasuredDimension(w,h);
    }
    private void drawRoom(Canvas canvas,int width,int height){
        if(artH<=0)return;
        int bottom=artY+artH;
        if(previousHeight!=height||previousArtY!=artY||previousArtBottom!=bottom){
            previousHeight=height;previousArtY=artY;previousArtBottom=bottom;
            topScrim=new LinearGradient(0,0,0,Math.max(1,artY),
                headerTexture==null?new int[]{0xff241710,0xff362218}:new int[]{0xe824160e,0xb024160e,0x4424160e},
                null,Shader.TileMode.CLAMP);
            bottomScrim=new LinearGradient(0,bottom,0,Math.max(bottom+1,height),new int[]{0xff362218,0xff241710},null,Shader.TileMode.CLAMP);
        }
        if(artY>0){
            if(headerTexture!=null){
                textureBounds.set(0,0,width,artY);
                canvas.save();canvas.translate(0,artY);canvas.scale(1,-1);
                canvas.drawBitmap(headerTexture,null,textureBounds,marginPaint);canvas.restore();
            }
            marginPaint.setShader(topScrim);canvas.drawRect(0,0,width,artY,marginPaint);marginPaint.setShader(null);
        }
        marginPaint.setShader(bottomScrim);canvas.drawRect(0,bottom,width,height,marginPaint);marginPaint.setShader(null);
    }
    @Override protected void onLayout(boolean changed,int l,int t,int r,int b){
        roomViewport.layout(0,0,r-l,b-t);
        header.layout(insetL+dp(10),insetT,insetL+dp(10)+header.getMeasuredWidth(),insetT+headerH);
        if(footer!=null)footer.layout(footerLeft,footerTop,footerLeft+footer.getMeasuredWidth(),footerTop+footer.getMeasuredHeight());
    }
    /** Background and its anchored controls form one cube face. Fixed chrome
     * remains a sibling above the animation viewport, not part of the snapshot. */
    private final class SceneLayer extends ViewGroup {
        SceneLayer(Context c){super(c);setWillNotDraw(false);setBackgroundColor(0xff261913);}
        @Override protected void onMeasure(int ws,int hs){
            int w=MeasureSpec.getSize(ws),h=MeasureSpec.getSize(hs);
            exact(image,artW,artH);
            exact(edgeFade,artW,Math.min(artH,tall?Math.max(0,insetT+headerH+dp(24)-artY):dp(26)));
            if(tall)exact(bottomFade,artW,Math.min(artH,Math.max(dp(32),insetB+dp(20))));
            for(Anchor a:anchors)if(a.view.getVisibility()!=GONE){
                int aw=Math.max(0,x(a.x2)-x(a.x1)),ah=Math.max(0,y(a.y2)-y(a.y1));
                if(a.wrap)a.view.measure(MeasureSpec.makeMeasureSpec(aw,MeasureSpec.EXACTLY),MeasureSpec.makeMeasureSpec(ah,MeasureSpec.AT_MOST));
                else exact(a.view,aw,ah);
            }
            setMeasuredDimension(w,h);
        }
        @Override protected void onDraw(Canvas c){super.onDraw(c);drawRoom(c,getWidth(),getHeight());}
        @Override protected void onLayout(boolean changed,int l,int t,int r,int b){
            image.layout(artX,artY,artX+artW,artY+artH);
            edgeFade.layout(artX,artY,artX+artW,artY+edgeFade.getMeasuredHeight());
            if(tall)bottomFade.layout(artX,artY+artH-bottomFade.getMeasuredHeight(),artX+artW,artY+artH);
            for(Anchor a:anchors)if(a.view.getVisibility()!=GONE){
                int top=artY+y(a.y1);a.view.layout(artX+x(a.x1),top,artX+x(a.x2),top+a.view.getMeasuredHeight());
            }
        }
    }
}
