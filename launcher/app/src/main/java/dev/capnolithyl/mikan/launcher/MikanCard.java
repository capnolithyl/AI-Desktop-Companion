package dev.capnolithyl.mikan.launcher;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.graphics.drawable.TransitionDrawable;
import android.animation.ValueAnimator;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

final class MikanCard {
    private static final int PEACH=0xffffbf88,CREAM=0xffffe9d5,MUTED=0xffe1bda9;
    private final Context context;
    private final FrameLayout root;
    private final TextView greeting,subtitle,actionHint,name;
    private final LinearLayout copy,heading,bubble;
    private final View headingGap,messageGap;
    private final ImageView picture;
    private final Drawable fallbackArtwork;
    private final java.util.function.BiFunction<MikanExpression,String,Drawable> expressionArt;
    private String shownArtKey;
    private Drawable shownArtwork;
    private int artRevision;
    private MikanRemarks.Remark currentRemark;
    private boolean bubbleTouch,sceneOnly,artworkOnly;
    private String fallback="";
    MikanCard(Context context,Drawable artwork,boolean transparent,String shortcutLabel,Runnable open,java.util.function.Consumer<MikanRemarks.Remark> onRemark,java.util.function.BiFunction<MikanExpression,String,Drawable> expressionArt){
        this.context=context;this.fallbackArtwork=artwork;this.expressionArt=expressionArt;
        root=new FrameLayout(context){
            @Override protected void onMeasure(int widthSpec,int heightSpec){
                if(artworkOnly)fitArtwork(widthSpec,heightSpec);else if(!sceneOnly)fitContent(widthSpec,heightSpec);
                super.onMeasure(widthSpec,heightSpec);
            }
        };root.setMinimumHeight(dp(172));root.setClipToOutline(true);
        GradientDrawable background=MikanTheme.panel(context,25);
        root.setBackground(background);root.setElevation(dp(2));
        LinearLayout row=new LinearLayout(context);row.setOrientation(LinearLayout.HORIZONTAL);row.setGravity(Gravity.CENTER_VERTICAL);row.setBaselineAligned(false);
        root.addView(row,new FrameLayout.LayoutParams(-1,-1));
        FrameLayout art=new FrameLayout(context);
        row.addView(art,new LinearLayout.LayoutParams(0,-1,0.94f));
        picture=new ImageView(context);picture.setImageDrawable(artwork);picture.setScaleType(transparent?ImageView.ScaleType.FIT_END:ImageView.ScaleType.CENTER_CROP);
        art.addView(picture,new FrameLayout.LayoutParams(-1,-1));
        if(!transparent){
            View fade=new View(context);
            fade.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,new int[]{0x00000000,0x003d2928,0x903d2928,0xff44302b}));
            art.addView(fade,new FrameLayout.LayoutParams(dp(65),-1,Gravity.RIGHT));
        }
        ImageView spark=new ImageView(context);spark.setImageDrawable(new MikanMark(MikanMark.SPARK,PEACH));
        FrameLayout.LayoutParams sparkParams=new FrameLayout.LayoutParams(dp(24),dp(24),Gravity.TOP|Gravity.RIGHT);sparkParams.topMargin=dp(12);sparkParams.rightMargin=dp(3);art.addView(spark,sparkParams);
        copy=new LinearLayout(context);copy.setOrientation(LinearLayout.VERTICAL);copy.setGravity(Gravity.CENTER_VERTICAL);copy.setPadding(dp(2),dp(11),dp(12),dp(11));
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1.06f));
        heading=new LinearLayout(context);heading.setGravity(Gravity.CENTER_VERTICAL);copy.addView(heading);
        name=label("Mikan ♡",20,PEACH,true);name.setSingleLine(true);name.setEllipsize(android.text.TextUtils.TruncateAt.END);name.setTypeface(Typeface.create("casual",Typeface.ITALIC));heading.addView(name,new LinearLayout.LayoutParams(0,-2,1));
        ImageView paw=new ImageView(context);paw.setImageDrawable(new MikanMark(MikanMark.PAW,PEACH));heading.addView(paw,new LinearLayout.LayoutParams(dp(18),dp(18)));
        headingGap=space(copy,6);
        bubble=new LinearLayout(context);bubble.setOrientation(LinearLayout.VERTICAL);
        bubble.setBackground(new Bubble(context));bubble.setPadding(dp(16),dp(9),dp(9),dp(9));copy.addView(bubble,new LinearLayout.LayoutParams(-1,-2));
        greeting=label("",16,CREAM,true);greeting.setSingleLine(true);greeting.setEllipsize(android.text.TextUtils.TruncateAt.END);bubble.addView(greeting);
        messageGap=space(bubble,3);subtitle=label("",13,MUTED,false);subtitle.setMaxLines(6);subtitle.setEllipsize(android.text.TextUtils.TruncateAt.END);bubble.addView(subtitle);
        actionHint=label("",10,PEACH,true);actionHint.setGravity(Gravity.END);actionHint.setSingleLine(true);actionHint.setEllipsize(android.text.TextUtils.TruncateAt.END);actionHint.setVisibility(View.GONE);bubble.addView(actionHint,new LinearLayout.LayoutParams(-1,-2));
        art.setFocusable(true);art.setContentDescription(shortcutLabel);art.setOnClickListener(v->open.run());
        art.setForeground(ripple(12));
        // Separate targets. Freeze the visible remark during a touch so its action
        // cannot change between finger down and finger up.
        bubble.setForeground(ripple(15));
        bubble.setOnTouchListener((v,event)->{
            int action=event.getActionMasked();
            if(action==android.view.MotionEvent.ACTION_DOWN)bubbleTouch=true;
            if(action==android.view.MotionEvent.ACTION_UP||action==android.view.MotionEvent.ACTION_CANCEL)bubbleTouch=false;
            return false;
        });
        bubble.setOnClickListener(v->{if(currentRemark!=null)onRemark.accept(currentRemark);});
        updateGreeting(java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY));
        setRemark(null);
    }
    View view(){return root;}
    void useScene(){picture.setVisibility(View.INVISIBLE);root.setBackground(null);root.setElevation(0);root.setClipToOutline(false);}
    void sceneBubble(Runnable open){
        sceneOnly=true;useScene();root.setMinimumHeight(0);
        LinearLayout row=(LinearLayout)root.getChildAt(0);
        row.removeViewAt(0);row.setLayoutParams(new FrameLayout.LayoutParams(-1,-2));
        copy.setLayoutParams(new LinearLayout.LayoutParams(-1,-2));copy.setPadding(0,0,0,0);
        name.setTextSize(17);greeting.setTextSize(13);subtitle.setTextSize(12);subtitle.setMaxLines(4);
        headingGap.getLayoutParams().height=dp(3);
        bubble.setPadding(dp(13),dp(6),dp(7),dp(6));
        heading.setOnClickListener(v->open.run());heading.setFocusable(true);heading.setContentDescription("Open Mikan");
    }
    void artworkBubble(Runnable open,boolean pocket){
        sceneBubble(open);artworkOnly=true;
        copy.removeView(heading);copy.removeView(headingGap);
        bubble.addView(heading,0,new LinearLayout.LayoutParams(-1,-2));
        name.setText(pocket?"Pocket Mikan ↗":"Mikan Web ↗");name.setTypeface(Typeface.create("serif",Typeface.NORMAL));
        name.setTextColor(HouseType.HONEY);heading.setContentDescription(pocket?"Open Pocket Mikan":"Open Mikan Web");
        View paw=heading.getChildAt(1);paw.setLayoutParams(new LinearLayout.LayoutParams(dp(13),dp(13)));
        bubble.setBackground(new Bubble(context,true));bubble.setPadding(dp(16),dp(5),dp(8),dp(5));
        greeting.setTextColor(HouseType.IVORY);subtitle.setTextColor(HouseType.IVORY);actionHint.setTextColor(HouseType.HONEY);
        HouseType.display(greeting);HouseType.detail(subtitle);HouseType.detail(actionHint);
        size(name,11);size(greeting,12);size(subtitle,11);size(actionHint,9);gapSize(messageGap,2);
        subtitle.setMaxLines(2);
    }
    private void fitArtwork(int widthSpec,int heightSpec){
        int width=View.MeasureSpec.getSize(widthSpec),height=View.MeasureSpec.getSize(heightSpec);
        int inner=Math.max(1,width-bubble.getPaddingLeft()-bubble.getPaddingRight());
        // Keep both explicit actions visible, even for long remarks or larger
        // system fonts. Only the preview text may be ellipsized.
        int chrome=bubble.getPaddingTop()+bubble.getPaddingBottom()+naturalHeight(heading,inner)
            +naturalHeight(greeting,inner)+messageGap.getLayoutParams().height
            +(actionHint.getVisibility()==View.GONE?0:naturalHeight(actionHint,inner));
        int lines=Math.max(1,Math.min(2,(height-chrome)/Math.max(1,subtitle.getLineHeight())));
        if(subtitle.getMaxLines()!=lines)subtitle.setMaxLines(lines);
    }
    void embed(){root.setBackground(null);root.setElevation(0);root.setClipToOutline(false);root.setMinimumHeight(0);}
    /** Fit the character and copy into the actual grid rectangle, not an
     * intrinsic 172dp card inside a ScrollView. Section mode remains natural. */
    private void fitContent(int widthSpec,int heightSpec){
        boolean fixed=View.MeasureSpec.getMode(heightSpec)==View.MeasureSpec.EXACTLY;
        int height=View.MeasureSpec.getSize(heightSpec),width=View.MeasureSpec.getSize(widthSpec);
        boolean compact=fixed&&(height<dp(185)||width<dp(340));
        boolean tight=fixed&&(height<dp(135)||width<dp(280));
        int outerY=dp(tight?4:compact?6:11),innerY=dp(tight?4:compact?6:9);
        copy.setPadding(dp(2),outerY,dp(compact?8:12),outerY);
        bubble.setPadding(dp(compact?13:16),innerY,dp(compact?7:9),innerY);
        gapSize(headingGap,tight?3:compact?4:6);gapSize(messageGap,compact?2:3);
        size(name,tight?15:compact?18:20);size(greeting,tight?12:compact?14:16);
        size(subtitle,tight?11:compact?12:13);size(actionHint,tight?9:10);
        int lines=6;
        if(fixed){
            // Measure real chrome at the current font scale; reserve the action
            // label rather than allowing a long remark to push it offscreen.
            int copyWidth=Math.max(1,Math.round(width*.53f)-copy.getPaddingLeft()-copy.getPaddingRight());
            int innerWidth=Math.max(1,copyWidth-bubble.getPaddingLeft()-bubble.getPaddingRight());
            int chrome=copy.getPaddingTop()+copy.getPaddingBottom()+naturalHeight(heading,copyWidth)
                +headingGap.getLayoutParams().height+bubble.getPaddingTop()+bubble.getPaddingBottom()
                +naturalHeight(greeting,innerWidth)+messageGap.getLayoutParams().height
                +(actionHint.getVisibility()==View.GONE?0:naturalHeight(actionHint,innerWidth));
            lines=WidgetSizing.fittingLines(height,chrome,subtitle.getLineHeight(),8);
        }
        if(subtitle.getMaxLines()!=lines)subtitle.setMaxLines(lines);
    }
    private int naturalHeight(View v,int width){
        v.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(0,View.MeasureSpec.UNSPECIFIED));
        return v.getMeasuredHeight();
    }
    private void size(TextView v,int sp){
        float px=android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP,sp,context.getResources().getDisplayMetrics());
        if(Math.abs(v.getTextSize()-px)>.1f)v.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX,px);
    }
    private void gapSize(View v,int amount){
        android.view.ViewGroup.LayoutParams p=v.getLayoutParams();int h=dp(amount);
        if(p.height!=h){p.height=h;v.setLayoutParams(p);}
    }
    private RippleDrawable ripple(int radius){
        GradientDrawable mask=new GradientDrawable();mask.setColor(Color.WHITE);mask.setCornerRadius(dp(radius));
        return new RippleDrawable(ColorStateList.valueOf(0x22ffbf88),null,mask);
    }
    void setRemark(MikanRemarks.Remark value){
        if(bubbleTouch)return;
        currentRemark=value;updateExpression(value==null?MikanExpression.DEFAULT:value.expression,value==null?null:value.portraitAsset);String note=value==null?fallback:value.text;
        if(!note.contentEquals(subtitle.getText()))subtitle.setText(note);
        boolean actionable=value!=null&&value.actionable();
        String hint=actionable?value.label+" ↗":"";
        if(!hint.contentEquals(actionHint.getText()))actionHint.setText(hint);
        int visibility=actionable?View.VISIBLE:View.GONE;if(actionHint.getVisibility()!=visibility)actionHint.setVisibility(visibility);
        bubble.setClickable(value!=null);bubble.setFocusable(value!=null);
        String description=greeting.getText()+". "+note+(actionable?". Open "+value.label:value!=null?". Tap for another remark.":"");
        if(!description.contentEquals(bubble.getContentDescription()==null?"":bubble.getContentDescription()))bubble.setContentDescription(description);
    }
    private void updateExpression(MikanExpression expression,String portraitAsset){
        String key=portraitAsset==null?expression.asset():portraitAsset;
        if(expressionArt==null||key.equals(shownArtKey))return;
        shownArtKey=key;
        Drawable next=expressionArt.apply(expression,portraitAsset);if(next==null)next=fallbackArtwork;
        Drawable previous=shownArtwork;shownArtwork=next;
        int revision=++artRevision;
        if(previous==null||next==null||previous==next||!picture.isAttachedToWindow()||!ValueAnimator.areAnimatorsEnabled()){
            picture.setImageDrawable(next);return;
        }
        TransitionDrawable transition=new TransitionDrawable(new Drawable[]{previous,next});
        transition.setCrossFadeEnabled(true);picture.setImageDrawable(transition);transition.startTransition(220);
        final Drawable target=next;
        picture.postDelayed(()->{if(artRevision==revision)picture.setImageDrawable(target);},240);
    }
    void updateGreeting(int hour){
        String hello=hour<5?"Still awake? ♡":hour<12?"Good morning ♡":hour<18?"Good afternoon ♡":"Good evening ♡";
        String note=hour<5?"A little rest sounds nice.":hour<12?"Ready for a fresh start?":hour<18?"Take a little coffee break.":"Time to get cozy.";
        if(!hello.contentEquals(greeting.getText()))greeting.setText(hello);
        fallback=note;setRemark(currentRemark);
    }
    private int dp(float n){return Math.round(n*context.getResources().getDisplayMetrics().density);}
    private View space(LinearLayout parent,int n){View gap=new View(context);parent.addView(gap,new LinearLayout.LayoutParams(1,dp(n)));return gap;}
    private TextView label(String value,int size,int color,boolean bold){TextView v=new TextView(context);v.setText(value);v.setTextSize(size);v.setTextColor(color);v.setIncludeFontPadding(false);if(bold)v.setTypeface(Typeface.DEFAULT,Typeface.BOLD);return v;}
    private GradientDrawable gradient(int top,int bottom,int radius,int border){GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{top,bottom});d.setCornerRadius(dp(radius));d.setStroke(dp(1),border);return d;}
    private static final class Bubble extends Drawable {
        private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        private final float density;
        private final boolean house;
        Bubble(Context c){this(c,false);}
        Bubble(Context c,boolean house){density=c.getResources().getDisplayMetrics().density;this.house=house;}
        @Override public void draw(Canvas canvas){
            float w=getBounds().width()/density,h=getBounds().height()/density;
            if(w<20||h<22)return;
            canvas.save();canvas.translate(getBounds().left,getBounds().top);canvas.scale(density,density);
            float radius=Math.min(house?12:15,Math.min((w-9)/2,h/2)-1),tail=Math.min(h-8,Math.max(19,h*.68f));
            Path p=new Path();p.moveTo(9+radius,1);p.lineTo(w-radius-1,1);p.quadTo(w-1,1,w-1,1+radius);p.lineTo(w-1,h-radius-1);p.quadTo(w-1,h-1,w-radius-1,h-1);p.lineTo(9+radius,h-1);p.quadTo(9,h-1,9,h-radius-1);p.lineTo(9,tail+4);p.quadTo(4,tail+6,1,tail+2);p.quadTo(7,tail-2,9,tail-10);p.lineTo(9,1+radius);p.quadTo(9,1,9+radius,1);p.close();
            paint.setStyle(Paint.Style.FILL);paint.setColor(house?0xf240261a:0xff6b4838);canvas.drawPath(p,paint);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(1);paint.setColor(house?0xffd49a5d:0xffb68158);canvas.drawPath(p,paint);
            canvas.restore();
        }
        @Override public void setAlpha(int alpha){paint.setAlpha(alpha);invalidateSelf();}
        @Override public void setColorFilter(ColorFilter filter){paint.setColorFilter(filter);invalidateSelf();}
        @Override public int getOpacity(){return PixelFormat.TRANSLUCENT;}
    }
}
