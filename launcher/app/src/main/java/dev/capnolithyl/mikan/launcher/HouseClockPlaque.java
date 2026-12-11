package dev.capnolithyl.mikan.launcher;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.view.View;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Live lettering in the approved illustrated plaque's own coordinate system.
 * Fixed proportions match the concept, with width fitting for longer times. */
final class HouseClockPlaque extends View {
    private static final float W=270f,H=140f;
    private static final Typeface SERIF=Typeface.create("serif",Typeface.NORMAL);
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
    private final Paint rule=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Shader paintTone=new LinearGradient(0,20,0,132,0xffffedcf,0xfff3c38c,Shader.TileMode.CLAMP);
    private String time="",period="",day="";
    HouseClockPlaque(Context context){
        super(context);ink.setTypeface(SERIF);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
        update(new Date());
    }
    void update(Date now){
        boolean use24=android.text.format.DateFormat.is24HourFormat(getContext());
        Locale locale=Locale.getDefault();
        String t=new SimpleDateFormat(use24?"HH:mm":"h:mm",locale).format(now);
        String p=use24?"":new SimpleDateFormat("a",locale).format(now);
        String d=new SimpleDateFormat("EEE, MMM d",locale).format(now);
        if(t.equals(time)&&p.equals(period)&&d.equals(day))return;
        time=t;period=p;day=d;
        setContentDescription(time+(period.isEmpty()?"":" "+period)+", "+day);
        invalidate();
    }
    private float width(String text,float size){ink.setTextSize(size);return ink.measureText(text);}
    private void lettering(Canvas canvas,String text,float size,float x,float baseline){
        ink.setTextSize(size);
        ink.setColor(0xffffe5bd);
        ink.setShader(paintTone);
        ink.setShadowLayer(1.7f,1f,2f,0xe52b1308);
        canvas.drawText(text,x,baseline,ink);
        ink.clearShadowLayer();ink.setShader(null);
    }
    @Override protected void onDraw(Canvas canvas){
        super.onDraw(canvas);
        if(getWidth()==0||getHeight()==0)return;
        float scale=Math.min(getWidth()/W,getHeight()/H);
        canvas.save();canvas.translate((getWidth()-W*scale)/2f,(getHeight()-H*scale)/2f);canvas.scale(scale,scale);
        canvas.rotate(1.5f,W/2,H/2);
        // Time dominates the plaque. AM/PM shares its baseline, as in the concept.
        float main=83f,small=23f,gap=period.isEmpty()?0:9f;
        float tw=width(time,main),pw=width(period,small);
        float fit=Math.min(1f,248f/Math.max(1f,tw+pw+gap));
        main*=fit;small*=fit;gap*=fit;
        tw=width(time,main);pw=width(period,small);
        float start=(W-tw-pw-gap)/2f;
        lettering(canvas,time,main,start,84f);
        if(!period.isEmpty())lettering(canvas,period,small,start+tw+gap,84f);
        // Restrained golden line, with a darker edge to suggest painted detail.
        rule.setStrokeWidth(1.5f);rule.setColor(0x99250f06);canvas.drawLine(24,101,246,101,rule);
        rule.setStrokeWidth(1f);rule.setColor(0xc9e5a760);canvas.drawLine(24,99.5f,246,99.5f,rule);
        float dateSize=27f;float dw=width(day,dateSize);
        if(dw>222f){dateSize*=222f/dw;dw=width(day,dateSize);}
        lettering(canvas,day,dateSize,(W-dw)/2f,132f);
        canvas.restore();
    }
}
