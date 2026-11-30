package dev.capnolithyl.mikan.launcher;

import java.util.Arrays;

public final class WidgetSizingTest {
    static void check(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args){
        if(!WidgetSizing.adaptive("widget:chatGptPage")||!WidgetSizing.adaptive("widget:cinemaPage")||WidgetSizing.adaptive("widget:musicPage"))throw new AssertionError("adaptive keys");
        if(WidgetSizing.adaptiveHeight(5,82)!=410)throw new AssertionError("stable span");
        int[] exact=new int[5];WidgetSizing.fitExact(exact,503);if(java.util.Arrays.stream(exact).sum()!=503||exact[0]!=101||exact[4]!=100)throw new AssertionError("viewport fit");

        check(WidgetSizing.requiredHeight(350,3,3,44)==350);
        check(WidgetSizing.requiredHeight(350,4,3,44)==394);
        check(WidgetSizing.requiredHeight(350,2,3,44)==350);
        check(WidgetSizing.requiredHeight(30,4,3,44)==176);
        int[] rows={44,44,44,44};
        WidgetSizing.ensureHeight(rows,0,2,130);
        check(Arrays.equals(rows,new int[]{65,65,44,44}));
        WidgetSizing.ensureHeight(rows,0,2,100);
        check(Arrays.equals(rows,new int[]{65,65,44,44}));
        WidgetSizing.ensureHeight(rows,1,2,132);
        check(rows[1]+rows[2]==132&&rows[0]==65&&rows[3]==44);
        int[] large={44,44,44,44,44,44};
        WidgetSizing.ensureHeight(large,0,6,200);
        check(Arrays.equals(large,new int[]{44,44,44,44,44,44}));
        System.out.println("WidgetSizing tests passed");
    }
}
