package dev.capnolithyl.mikan.launcher;

import android.content.ClipData;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Point;
import android.graphics.drawable.GradientDrawable;
import android.view.DragEvent;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.ViewConfiguration;
import android.view.HapticFeedbackConstants;
import android.widget.Toast;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.ScrollView;
import java.util.*;

/** Fixed viewport-relative grid. Widgets never resize other tiles through content changes. */
final class MixedHomeGrid extends ViewGroup {
    interface Callbacks {void changed(Map<String,MixedLayout.Rect> layout);void rejected();void editItem(String key);void removeItem(String key);}
    private final Map<String,MixedLayout.Rect> positions;
    private final Map<String,MixedLayout.Spec> specs=new HashMap<>();
    private final Map<View,String> keys=new LinkedHashMap<>();
    private final Map<View,View> contents=new HashMap<>();
    private final int columns;private final boolean editing;private final Callbacks callbacks;
    private int[] edges;private int rows;private int viewportHeight;private Viewport viewport;private MixedLayout.Rect preview;private boolean valid;
    private String selected;private float downX,downY;
    private boolean placing;
    private int edgeVelocity;private Drag activeDrag;private float dragX,dragScreenY;
    private final Runnable autoScroll=new Runnable(){public void run(){
        if(edgeVelocity==0||activeDrag==null||viewport==null||!isAttachedToWindow())return;
        int before=viewport.getScrollY();viewport.scrollBy(0,edgeVelocity);
        if(before!=viewport.getScrollY()){
            int[] loc=new int[2];getLocationOnScreen(loc);preview=candidate(activeDrag,dragX,dragScreenY-loc[1]);checkPreview(activeDrag);invalidate();
        }
        postOnAnimation(this);
    }};
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private static final class Drag {
        final String key;final boolean resize;final float gripX,gripY;
        Drag(String key,boolean resize,float gripX,float gripY){this.key=key;this.resize=resize;this.gripX=gripX;this.gripY=gripY;}
    }
    MixedHomeGrid(Context c,int columns,boolean editing,Map<String,MixedLayout.Rect> positions,List<MixedLayout.Spec> specs,Callbacks callbacks){
        super(c);this.columns=columns;this.editing=editing;this.positions=new LinkedHashMap<>(positions);this.callbacks=callbacks;
        for(MixedLayout.Spec spec:specs)this.specs.put(spec.key,spec);
        rows=1;for(MixedLayout.Rect rect:positions.values())rows=Math.max(rows,rect.y+rect.h);if(editing)rows=Math.min(MixedLayout.ROW_LIMIT,Math.max(WidgetSizing.PAGE_ROWS,rows+2));
        setWillNotDraw(false);setClipChildren(false);
    }
    /** Supplies the same bounded viewport height in normal and edit mode before child measurement. */
    static final class Viewport extends ScrollView {
        private MixedHomeGrid grid;
        Viewport(Context c){super(c);setFillViewport(false);}
        void bind(MixedHomeGrid next){grid=next;next.viewport=this;requestLayout();}
        @Override protected void onMeasure(int w,int h){
            if(grid!=null){
                int available=Math.max(1,MeasureSpec.getSize(h)-getPaddingTop()-getPaddingBottom());
                if(grid.viewportHeight!=available){
                    grid.viewportHeight=available;grid.forceLayout();
                    if(getChildCount()>0)getChildAt(0).forceLayout();
                }
            }
            super.onMeasure(w,h);
        }
    }
    private void checkPreview(Drag drag){
        MixedLayout.Spec spec=specs.get(drag.key);
        valid=preview!=null&&spec!=null&&spec.accepts(preview,columns)&&MixedLayout.vacant(positions,drag.key,preview,columns);
    }
    private void stopAutoScroll(){edgeVelocity=0;activeDrag=null;removeCallbacks(autoScroll);}
    private void updateAutoScroll(Drag drag,float x,float y){
        if(viewport==null)return;
        int[] a=new int[2],b=new int[2];getLocationOnScreen(a);viewport.getLocationOnScreen(b);
        float local=a[1]+y-b[1];dragX=x;dragScreenY=a[1]+y;activeDrag=drag;
        int band=dp(56),v=0;
        if(local<band)v=-Math.max(1,Math.min(dp(20),(int)((band-local)/3)));
        else if(local>viewport.getHeight()-band)v=Math.max(1,Math.min(dp(20),(int)((local-viewport.getHeight()+band)/3)));
        if(v!=edgeVelocity){edgeVelocity=v;removeCallbacks(autoScroll);if(v!=0)postOnAnimation(autoScroll);}
    }
    @Override protected void onDetachedFromWindow(){stopAutoScroll();super.onDetachedFromWindow();}
    private int dp(float n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private GradientDrawable outline(int color){GradientDrawable d=new GradientDrawable();d.setColor(0x00000000);d.setCornerRadius(dp(12));d.setStroke(dp(1),color);return d;}
    void item(String key,View content){
        if(!positions.containsKey(key))return;
        FrameLayout frame=new FrameLayout(getContext());
        content.setOnDragListener(null);
        // Isolate elevated widget cards in their own layer. Their shadows must not
        // put them above the editor's touch surface (or its resize/remove controls).
        FrameLayout contentLayer=new FrameLayout(getContext());
        boolean nativeWidget=MixedLayout.nativeKey(key);
        int contentHeight=-1;
        contentLayer.addView(content,new FrameLayout.LayoutParams(-1,contentHeight,Gravity.TOP));
        frame.addView(contentLayer,new FrameLayout.LayoutParams(-1,contentHeight,Gravity.TOP));
        if(editing){
            contentLayer.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            View move=new View(getContext());move.setBackground(outline(0xbaffbf88));move.setContentDescription("Move "+key);move.setFocusable(true);
            move.setElevation(dp(2));
            move.setOnClickListener(v->select(key));
            // Ordinary swipes over the tile are free to scroll the parent.
            // Hold the body to move, or drag the explicit top-left handle.
            final float[] grip={0,0};
            move.setOnTouchListener((v,e)->{if(e.getActionMasked()==MotionEvent.ACTION_DOWN){grip[0]=e.getX();grip[1]=e.getY();}return false;});
            move.setOnLongClickListener(v->start(frame,key,false,grip[0],grip[1]));
            frame.addView(move,new FrameLayout.LayoutParams(-1,-1));
            TextView mover=new TextView(getContext());mover.setText("⠿");mover.setTextColor(0xffffe9d5);mover.setTextSize(18);mover.setGravity(Gravity.CENTER);mover.setContentDescription("Drag "+key);mover.setBackground(controlBackground());mover.setElevation(dp(4));mover.setFocusable(true);mover.setOnClickListener(v->select(key));
            installMoveGesture(mover,frame,key);
            frame.addView(mover,new FrameLayout.LayoutParams(dp(36),dp(36),Gravity.TOP|Gravity.LEFT));
            if(key.startsWith("widget:")){
                TextView handle=new TextView(getContext());handle.setText("↘");handle.setTextColor(0xffffe9d5);handle.setTextSize(17);handle.setGravity(Gravity.CENTER);handle.setContentDescription("Resize "+key);handle.setBackground(controlBackground());handle.setElevation(dp(4));handle.setFocusable(true);handle.setOnClickListener(v->callbacks.editItem(key));handle.setOnLongClickListener(v->start(frame,key,true,frame.getWidth()-dp(18),frame.getHeight()-dp(18)));
                FrameLayout.LayoutParams hp=new FrameLayout.LayoutParams(dp(36),dp(36),Gravity.BOTTOM|Gravity.RIGHT);frame.addView(handle,hp);
            }
            if(!key.startsWith("widget:")||nativeWidget){
                TextView remove=new TextView(getContext());remove.setText("−");remove.setTextSize(22);remove.setTextColor(0xffffe9d5);remove.setGravity(Gravity.CENTER);
                GradientDrawable background=new GradientDrawable();background.setColor(0xff704339);background.setCornerRadius(dp(18));background.setStroke(dp(1),0xffb68158);remove.setBackground(background);remove.setElevation(dp(4));
                CharSequence label=content.getContentDescription();remove.setContentDescription("Remove "+(label==null?"shortcut":label)+" from Home");remove.setFocusable(true);
                remove.setOnClickListener(v->callbacks.removeItem(key));
                frame.addView(remove,new FrameLayout.LayoutParams(dp(36),dp(36),Gravity.TOP|Gravity.RIGHT));
            }
        }
        keys.put(frame,key);contents.put(frame,content);addView(frame,new ViewGroup.LayoutParams(-1,-2));
    }
    private GradientDrawable controlBackground(){
        GradientDrawable background=new GradientDrawable();background.setColor(0xff704339);background.setCornerRadius(dp(18));background.setStroke(dp(1),0xffb68158);return background;
    }
    private void installMoveGesture(View surface,View frame,String key){
        surface.setOnTouchListener(new View.OnTouchListener(){
            float x,y;boolean started;
            final int slop=ViewConfiguration.get(getContext()).getScaledTouchSlop();
            @Override public boolean onTouch(View v,MotionEvent event){
                switch(event.getActionMasked()){
                    case MotionEvent.ACTION_DOWN:
                        x=event.getX();y=event.getY();started=false;
                        if(v.getParent()!=null)v.getParent().requestDisallowInterceptTouchEvent(true);
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        if(!started&&Math.hypot(event.getX()-x,event.getY()-y)>slop){
                            started=start(frame,key,false,x,y);
                            if(started)v.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                        if(v.getParent()!=null)v.getParent().requestDisallowInterceptTouchEvent(false);
                        if(!started&&Math.hypot(event.getX()-x,event.getY()-y)<=slop)v.performClick();
                        return true;
                    case MotionEvent.ACTION_CANCEL:
                        if(v.getParent()!=null)v.getParent().requestDisallowInterceptTouchEvent(false);return true;
                    default:return true;
                }
            }
        });
    }
    private void select(String key){
        selected=key.equals(selected)?null:key;invalidate();
        if(selected!=null)Toast.makeText(getContext(),"Use the drag handle, hold the tile, or tap an empty destination.",Toast.LENGTH_SHORT).show();
    }
    void compact(){if(editing){selected=null;callbacks.changed(MixedLayout.compact(positions,columns));}}
    private boolean start(View frame,String key,boolean resize,float gripX,float gripY){
        selected=null;invalidate();
        final int px=Math.max(0,Math.min(frame.getWidth()-1,Math.round(gripX)));
        final int py=Math.max(0,Math.min(frame.getHeight()-1,Math.round(gripY)));
        View.DragShadowBuilder shadow=new View.DragShadowBuilder(frame){
            @Override public void onProvideShadowMetrics(Point size,Point touch){
                super.onProvideShadowMetrics(size,touch);
                touch.set(px,py);
            }
        };
        return frame.startDragAndDrop(ClipData.newPlainText("mikan-grid",key),shadow,new Drag(key,resize,px,py),0);
    }
    @Override protected void onMeasure(int widthSpec,int heightSpec){
        int width=MeasureSpec.getSize(widthSpec);
        int height=viewportHeight>0?viewportHeight:dp(640);
        edges=new int[rows+1];for(int y=0;y<=rows;y++)edges[y]=WidgetSizing.edge(y,height);
        for(Map.Entry<View,String> entry:keys.entrySet()){
            MixedLayout.Rect r=positions.get(entry.getValue());entry.getKey().measure(MeasureSpec.makeMeasureSpec(Math.max(1,(r.x+r.w)*width/columns-r.x*width/columns-dp(6)),MeasureSpec.EXACTLY),MeasureSpec.makeMeasureSpec(Math.max(1,edges[r.y+r.h]-edges[r.y]-dp(6)),MeasureSpec.EXACTLY));
        }
        setMeasuredDimension(width,resolveSize(edges[rows],heightSpec));
    }
    @Override protected void onLayout(boolean changed,int l,int t,int r,int b){
        int width=getWidth();
        for(Map.Entry<View,String> entry:keys.entrySet()){
            MixedLayout.Rect pos=positions.get(entry.getValue());int x=pos.x*width/columns+dp(3),y=edges[pos.y]+dp(3);
            View v=entry.getKey();v.layout(x,y,x+v.getMeasuredWidth(),y+v.getMeasuredHeight());
        }
    }
    @Override protected void onDraw(Canvas c){
        super.onDraw(c);if(!editing||edges==null)return;
        paint.setColor(0x557f5946);paint.setStrokeWidth(dp(1));
        for(int x=0;x<=columns;x++)c.drawLine(x*getWidth()/columns,0,x*getWidth()/columns,edges[rows],paint);
        for(int y:edges)c.drawLine(0,y,getWidth(),y,paint);
    }
    @Override protected void dispatchDraw(Canvas c){
        super.dispatchDraw(c);
        MixedLayout.Rect chosen=selected==null?null:positions.get(selected);
        if(chosen!=null&&edges!=null){
            paint.setColor(0xffffbf88);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(dp(2));
            c.drawRect(chosen.x*getWidth()/columns+dp(2),edges[chosen.y]+dp(2),(chosen.x+chosen.w)*getWidth()/columns-dp(2),edges[chosen.y+chosen.h]-dp(2),paint);
            paint.setStyle(Paint.Style.FILL);
        }
        if(preview==null||edges==null||!preview.fits(columns)||preview.y+preview.h>rows)return;
        paint.setColor(valid?0x6659c287:0x77d16e5b);c.drawRect(preview.x*getWidth()/columns,edges[preview.y],(preview.x+preview.w)*getWidth()/columns,edges[preview.y+preview.h],paint);
    }
    private int rowAt(float y){int row=0;while(row+1<rows&&y>=edges[row+1])row++;return row;}
    private MixedLayout.Rect candidate(Drag drag,float x,float y){
        MixedLayout.Rect old=positions.get(drag.key);if(old==null||edges==null)return null;
        int col=Math.max(0,Math.min(columns-1,(int)(x*columns/Math.max(1,getWidth())))),row=rowAt(y);
        if(drag.resize)return new MixedLayout.Rect(old.x,old.y,col-old.x+1,row-old.y+1);
        // Preserve the actual grip point instead of making the widget jump to
        // its center. Account for the frame's three-dp grid inset.
        float cellWidth=getWidth()/(float)columns;
        int left=Math.max(0,Math.min(columns-old.w,Math.round((x-drag.gripX-dp(3))/cellWidth)));
        float top=y-drag.gripY-dp(3);
        int upper=rowAt(top);
        if(upper+1<rows&&Math.abs(edges[upper+1]-top)<Math.abs(edges[upper]-top))upper++;
        return new MixedLayout.Rect(left,Math.max(0,Math.min(rows-old.h,upper)),old.w,old.h);
    }
    @Override public boolean onInterceptTouchEvent(MotionEvent event){
        if(editing&&selected!=null&&event.getActionMasked()==MotionEvent.ACTION_DOWN){
            // Only a tap on empty grid space is a placement gesture. Touching any
            // tile still permits direct dragging, resize or removal.
            for(View child:keys.keySet())if(event.getX()>=child.getLeft()&&event.getX()<child.getRight()&&event.getY()>=child.getTop()&&event.getY()<child.getBottom())return false;
            placing=true;return true;
        }
        return super.onInterceptTouchEvent(event);
    }
    @Override public boolean onTouchEvent(MotionEvent event){
        if(!editing||selected==null||!placing)return super.onTouchEvent(event);
        switch(event.getActionMasked()){
            case MotionEvent.ACTION_DOWN:downX=event.getX();downY=event.getY();return true;
            case MotionEvent.ACTION_MOVE:return true;
            case MotionEvent.ACTION_CANCEL:placing=false;return true;
            case MotionEvent.ACTION_UP:
                placing=false;
                int slop=ViewConfiguration.get(getContext()).getScaledTouchSlop();
                if(Math.abs(event.getX()-downX)>slop||Math.abs(event.getY()-downY)>slop||edges==null)return true;
                MixedLayout.Rect old=positions.get(selected);
                if(old==null){selected=null;invalidate();return true;}
                int x=Math.max(0,Math.min(columns-old.w,(int)(event.getX()*columns/Math.max(1,getWidth()))));
                int y=Math.min(rows-old.h,rowAt(event.getY()));
                MixedLayout.Rect dest=new MixedLayout.Rect(x,y,old.w,old.h);
                if(old.x==x&&old.y==y){selected=null;invalidate();return true;}
                if(MixedLayout.vacant(positions,selected,dest,columns)){
                    positions.put(selected,dest);selected=null;callbacks.changed(new LinkedHashMap<>(positions));
                }else callbacks.rejected();
                invalidate();return true;
            default:return true;
        }
    }
    @Override public boolean onDragEvent(DragEvent event){
        if(!editing||!(event.getLocalState() instanceof Drag))return false;
        Drag drag=(Drag)event.getLocalState();
        switch(event.getAction()){
            case DragEvent.ACTION_DRAG_STARTED:selected=null;placing=false;invalidate();return true;
            case DragEvent.ACTION_DRAG_LOCATION:
            case DragEvent.ACTION_DROP:
                if(event.getAction()==DragEvent.ACTION_DRAG_LOCATION)updateAutoScroll(drag,event.getX(),event.getY());else stopAutoScroll();
                preview=candidate(drag,event.getX(),event.getY());checkPreview(drag);
                if(event.getAction()==DragEvent.ACTION_DROP){
                    if(valid){positions.put(drag.key,preview);Map<String,MixedLayout.Rect> next=new LinkedHashMap<>(positions);post(()->callbacks.changed(next));}
                    else post(callbacks::rejected);
                    preview=null;
                }invalidate();return true;
            case DragEvent.ACTION_DRAG_EXITED:
            case DragEvent.ACTION_DRAG_ENDED:stopAutoScroll();preview=null;invalidate();return true;
            default:return true;
        }
    }
}
