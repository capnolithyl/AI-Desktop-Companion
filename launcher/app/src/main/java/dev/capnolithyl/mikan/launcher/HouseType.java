package dev.capnolithyl.mikan.launcher;

import android.graphics.Typeface;
import android.widget.TextView;

/** Offline system-font roles for the illustrated room, never Classic. */
final class HouseType {
    static final int IVORY=0xffffe6c4,HONEY=0xffe9bd90;
    private static final Typeface DISPLAY=Typeface.create("serif",Typeface.NORMAL);
    private static final Typeface DETAIL=Typeface.create("sans-serif",Typeface.NORMAL);
    private HouseType(){}
    static void display(TextView text){
        text.setTypeface(DISPLAY);
        text.setShadowLayer(text.getResources().getDisplayMetrics().density,0,1,0x992b170e);
    }
    static void detail(TextView text){
        text.setTypeface(DETAIL);text.setLetterSpacing(.01f);
        text.setShadowLayer(text.getResources().getDisplayMetrics().density,0,1,0x992b170e);
    }
}
