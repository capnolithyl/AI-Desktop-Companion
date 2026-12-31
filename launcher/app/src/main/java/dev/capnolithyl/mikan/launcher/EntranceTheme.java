package dev.capnolithyl.mikan.launcher;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;

/** Warm Twilight colors for the entrance only. Never use for room widgets. */
final class EntranceTheme {
    static final int CREAM=0xfff2dce5;
    static final int LAVENDER=0xffc7a0ce;
    static final int AMBER=0xffffa15f;
    static final int DIVIDER=0x70c77d75;
    private EntranceTheme(){}
    private static int dp(Context c,float n){return Math.round(n*c.getResources().getDisplayMetrics().density);}

    static GradientDrawable background(){
        return new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0xff191522,0xff211a2c,0xff302039,0xff211a2c});
    }
    private static GradientDrawable rounded(Context c,int radius,int[] colors,int outline){
        GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TL_BR,colors);
        d.setCornerRadius(dp(c,radius));d.setStroke(dp(c,1),outline);return d;
    }
    static GradientDrawable card(Context c){
        return rounded(c,18,new int[]{0xff35263d,0xff2c2338,0xff251b30},0xbac77d75);
    }
    static GradientDrawable tile(Context c){
        return rounded(c,15,new int[]{0xff3d2b48,0xff291b33},0x80c77d75);
    }
    static RippleDrawable button(Context c,int radius){
        GradientDrawable surface=rounded(c,radius,new int[]{0xff493044,0xff302039},0xffc77d75);
        GradientDrawable mask=new GradientDrawable();mask.setColor(0xffffffff);mask.setCornerRadius(dp(c,radius));
        return new RippleDrawable(ColorStateList.valueOf(0x33ffa15f),surface,mask);
    }
}
