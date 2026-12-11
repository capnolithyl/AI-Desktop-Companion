package dev.capnolithyl.mikan.launcher;

import android.animation.ValueAnimator;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.animation.DecelerateInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageView;

/** Animate the visible content viewport only. Never keep old widget hosts alive.
 * Snapshot is local, transient, bounded and never persisted. */
final class HomePageMotion {
    private View incoming;
    private ImageView outgoing;
    private Snapshot snapshot;
    private ViewTreeObserver.OnPreDrawListener pending;
    private int generation;
    private ValueAnimator cubeAnimator;
    static final class Snapshot {
        final Bitmap image;
        final float x,y;
        Snapshot(Bitmap image,float x,float y){this.image=image;this.x=x;this.y=y;}
        void release(){if(image!=null&&!image.isRecycled())image.recycle();}
    }
    Snapshot capture(View content){
        if(content==null||content.getWidth()<=0||content.getHeight()<=0)return null;
        float x=content.getTranslationX(),y=content.getTranslationY();
        int w=content.getWidth(),h=content.getHeight();
        float scale=Math.min(1f,(float)Math.sqrt(1500000d/((double)w*h)));
        Bitmap bitmap=null;
        try{
            bitmap=Bitmap.createBitmap(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)),Bitmap.Config.ARGB_8888);
            Canvas canvas=new Canvas(bitmap);canvas.scale((float)bitmap.getWidth()/w,(float)bitmap.getHeight()/h);
            content.draw(canvas);
            return new Snapshot(bitmap,x,y);
        }catch(RuntimeException|OutOfMemoryError ex){
            if(bitmap!=null)bitmap.recycle();
            return new Snapshot(null,x,y);
        }
    }
    void slide(FrameLayout viewport,View content,Snapshot old,int direction,boolean vertical,boolean cube){
        finish();snapshot=old;incoming=content;
        final int token=++generation;
        // Position before the next drawn frame, using the new viewport's measured width.
        pending=new ViewTreeObserver.OnPreDrawListener(){
            @Override public boolean onPreDraw(){
                ViewTreeObserver observer=content.getViewTreeObserver();
                if(observer.isAlive())observer.removeOnPreDrawListener(this);
                if(token!=generation)return true;
                pending=null;
                int width=viewport.getWidth(),height=viewport.getHeight();
                if(width<=0||height<=0||!ValueAnimator.areAnimatorsEnabled()){finish();return true;}
                if(cube&&old!=null&&old.image!=null){rotateCube(viewport,content,old,direction,vertical,token);return true;}
                float offset=old==null?0:vertical?old.y:old.x;
                int distance=vertical?height:width;
                float start=direction*distance+offset;
                if(vertical)content.setTranslationY(start);else content.setTranslationX(start);
                if(old!=null&&old.image!=null){
                    ImageView ghost=new ImageView(content.getContext());
                    ghost.setImageBitmap(old.image);ghost.setScaleType(ImageView.ScaleType.FIT_XY);
                    ghost.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                    viewport.addView(ghost,new FrameLayout.LayoutParams(width,height));
                    // Layout immediately: the overlay was added during pre-draw.
                    ghost.layout(0,0,width,height);if(vertical)ghost.setTranslationY(offset);else ghost.setTranslationX(offset);outgoing=ghost;
                    android.view.ViewPropertyAnimator motion=ghost.animate();if(vertical)motion.translationY(-direction*distance);else motion.translationX(-direction*distance);motion.setDuration(240).setInterpolator(new DecelerateInterpolator(1.5f)).start();
                }else{if(vertical)content.setTranslationY(direction*distance*.28f);else content.setTranslationX(direction*distance*.28f);content.setAlpha(.65f);}
                content.animate().translationX(0).translationY(0).alpha(1).setDuration(240).setInterpolator(new DecelerateInterpolator(1.5f)).withEndAction(()->{if(token==generation)finish();}).start();
                return true;
            }
        };
        content.getViewTreeObserver().addOnPreDrawListener(pending);
        content.invalidate();
    }
    /** Shared perspective and edge pivot keep the faces joined during rotation. */
    private static void pose(View view,int width,int height,float progress,int direction,boolean vertical,boolean entering){
        view.setCameraDistance(Math.max(width,height)*4f);
        boolean farEdge=entering?direction<0:direction>0;
        view.setPivotX(vertical?width*.5f:farEdge?width:0);
        view.setPivotY(vertical?(farEdge?height:0):height*.5f);
        float angle=HomePageRules.cubeAngle(progress,direction,vertical,entering);
        float offset=HomePageRules.cubeOffset(progress,vertical?height:width,direction,entering);
        view.setRotationX(vertical?angle:0);view.setRotationY(vertical?0:angle);
        view.setTranslationX(vertical?0:offset);view.setTranslationY(vertical?offset:0);
        // Subtle shading on the receding faces, without an extra rendered layer.
        view.setAlpha(1f-.12f*Math.abs(angle)/90f);
    }
    static void drag(View content,float offset,boolean vertical,boolean cube){
        if(content==null)return;
        if(!cube){if(vertical)content.setTranslationY(offset);else content.setTranslationX(offset);return;}
        int w=content.getWidth(),h=content.getHeight();if(w<=0||h<=0)return;
        int direction=offset<=0?1:-1;
        pose(content,w,h,HomePageRules.cubeProgress(offset,vertical?h:w,direction),direction,vertical,false);
    }
    private void rotateCube(FrameLayout viewport,View content,Snapshot old,int direction,boolean vertical,int token){
        int w=viewport.getWidth(),h=viewport.getHeight();
        ImageView ghost=new ImageView(content.getContext());ghost.setImageBitmap(old.image);ghost.setScaleType(ImageView.ScaleType.FIT_XY);
        ghost.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        viewport.addView(ghost,new FrameLayout.LayoutParams(w,h));ghost.layout(0,0,w,h);outgoing=ghost;
        float start=HomePageRules.cubeProgress(vertical?old.y:old.x,vertical?h:w,direction);
        pose(ghost,w,h,start,direction,vertical,false);pose(content,w,h,start,direction,vertical,true);
        ValueAnimator animator=ValueAnimator.ofFloat(start,1f);cubeAnimator=animator;
        animator.setDuration(Math.max(180,Math.round(320*(1-start))));
        animator.setInterpolator(new DecelerateInterpolator(1.4f));
        animator.addUpdateListener(a->{
            if(token!=generation)return;float p=(Float)a.getAnimatedValue();
            pose(ghost,w,h,p,direction,vertical,false);pose(content,w,h,p,direction,vertical,true);
        });
        animator.addListener(new android.animation.AnimatorListenerAdapter(){
            @Override public void onAnimationEnd(android.animation.Animator a){if(token==generation)finish();}
        });
        animator.start();
    }
    static void reset(View content){
        if(content==null)return;
        content.setTranslationX(0);content.setTranslationY(0);content.setRotationX(0);content.setRotationY(0);content.setAlpha(1);
        content.setPivotX(content.getWidth()*.5f);content.setPivotY(content.getHeight()*.5f);
    }
    void snapBack(View content){
        finish();
        if(content==null)return;
        incoming=content;
        if(!ValueAnimator.areAnimatorsEnabled()){finish();return;}
        final int token=++generation;
        content.animate().translationX(0).translationY(0).rotationX(0).rotationY(0).alpha(1).setDuration(150).setInterpolator(new DecelerateInterpolator()).withEndAction(()->{if(token==generation)finish();}).start();
    }
    void finish(){
        generation++;
        if(cubeAnimator!=null){ValueAnimator a=cubeAnimator;cubeAnimator=null;a.cancel();}
        if(incoming!=null){
            if(pending!=null){ViewTreeObserver observer=incoming.getViewTreeObserver();if(observer.isAlive())observer.removeOnPreDrawListener(pending);}
            incoming.animate().cancel();reset(incoming);incoming=null;
        }
        pending=null;
        if(outgoing!=null){
            outgoing.animate().cancel();outgoing.setImageDrawable(null);
            if(outgoing.getParent() instanceof FrameLayout)((FrameLayout)outgoing.getParent()).removeView(outgoing);
            outgoing=null;
        }
        // Drop the reference after removing the drawable; let Android reclaim pixels
        // safely rather than recycle a bitmap still referenced by a display list.
        snapshot=null;
    }
}
