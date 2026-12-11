package dev.capnolithyl.mikan.launcher;

/** Fixed grid geometry: content never participates in row sizing. */
final class WidgetSizing {
    static final int PAGE_ROWS=8;
    static int edge(int row,int viewportHeight){
        return (int)((long)Math.max(0,row)*Math.max(PAGE_ROWS,viewportHeight)/PAGE_ROWS);
    }
    static int height(int row,int span,int viewportHeight){
        return edge(row+span,viewportHeight)-edge(row,viewportHeight);
    }
    static int fittingLines(int height,int chrome,int lineHeight,int max){
        return Math.max(1,Math.min(Math.max(1,max),Math.max(0,height-chrome)/Math.max(1,lineHeight)));
    }
    // Work reminder content scales to its allocated rectangle, never the other way around.
    static int workTier(int widthDp,int heightDp,float fontScale){
        float scale=Math.max(1f,fontScale);
        if(widthDp<320*scale||heightDp<195*scale)return 0;
        if(heightDp<275*scale)return 1;
        if(heightDp<390*scale)return 2;
        return 3;
    }
    static int workPortrait(int widthDp,int heightDp,int tier){
        int target=tier==0?44:tier==1?64:tier==2?Math.min(112,heightDp/3):Math.min(176,heightDp/3);
        return Math.max(32,Math.min(target,widthDp/3));
    }
    /** Number of complete agenda rows that fit below the fixed heading. */
    static int agendaRows(int available,int[] rowHeights,int limit){
        int remaining=Math.max(0,available),count=0;
        for(int height:rowHeights){
            if(count>=limit||height>remaining)break;
            remaining-=Math.max(0,height);count++;
        }
        return count;
    }
    static boolean adaptive(String key){return "widget:runagaldrPage".equals(key)||"widget:chatGptPage".equals(key)||"widget:feastPage".equals(key)||"widget:cinemaPage".equals(key)||"widget:beholderPage".equals(key);}
}
