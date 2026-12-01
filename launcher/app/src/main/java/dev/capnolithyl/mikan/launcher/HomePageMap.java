package dev.capnolithyl.mikan.launcher;
import java.util.*;

/** A spatial map of existing numeric page IDs, independent of the contents of each page. */
final class HomePageMap {
    static final int SIDE=5,CAPACITY=SIDE*SIDE;
    // Start at the center; expand in rings. Page zero remains the default Home page.
    private static final int[] ORDER={12,13,17,11,7,14,18,22,16,10,6,2,8,19,23,21,15,5,1,3,9,24,20,0,4};
    private int[] cells;
    private HomePageMap(int[] cells){this.cells=cells;}
    static HomePageMap resolve(String raw,int count){
        if(count<1||count>CAPACITY)throw new IllegalArgumentException("Page map capacity");
        int[] cells=new int[count];Arrays.fill(cells,-1);boolean[] used=new boolean[CAPACITY];
        if(raw!=null&&raw.length()<=200){
            String[] fields=raw.split(",",-1);
            for(int i=0;i<Math.min(count,fields.length);i++){
                try{int cell=Integer.parseInt(fields[i]);if(cell>=0&&cell<CAPACITY&&!used[cell]){cells[i]=cell;used[cell]=true;}}catch(NumberFormatException ignored){}
            }
        }
        for(int i=0;i<count;i++)if(cells[i]<0)for(int cell:ORDER)if(!used[cell]){cells[i]=cell;used[cell]=true;break;}
        return new HomePageMap(cells);
    }
    static String checked(String raw){
        if(raw==null||raw.length()>200)throw new IllegalArgumentException("Invalid page map");
        if(raw.isEmpty())return "";
        String[] fields=raw.split(",",-1);if(fields.length>CAPACITY)throw new IllegalArgumentException("Too many pages");
        boolean[] used=new boolean[CAPACITY];
        for(String field:fields){int cell=Integer.parseInt(field);if(cell<0||cell>=CAPACITY||used[cell])throw new IllegalArgumentException("Invalid cell");used[cell]=true;}
        return resolve(raw,fields.length).encode();
    }
    String encode(){StringJoiner out=new StringJoiner(",");for(int cell:cells)out.add(Integer.toString(cell));return out.toString();}
    int cell(int page){return page>=0&&page<cells.length?cells[page]:-1;}
    int at(int cell){for(int i=0;i<cells.length;i++)if(cells[i]==cell)return i;return -1;}
    int count(){return cells.length;}
    /** Same absolute 5x5 positions as the full map: 0 empty, 1 occupied, 2 current. */
    byte[] miniature(int current){
        byte[] result=new byte[CAPACITY];
        for(int i=0;i<cells.length;i++)result[cells[i]]=(byte)(i==current?2:1);
        return result;
    }
    int neighbor(int page,int dx,int dy){return neighbor(page,dx,dy,false);}
    int neighbor(int page,int dx,int dy,boolean wrap){
        int cell=cell(page);if(cell<0||Math.abs(dx)+Math.abs(dy)!=1)return -1;
        int x=cell%SIDE,y=cell/SIDE;
        // Traverse at most one circuit, skipping empty cells, never return the starting page.
        for(int step=1;step<SIDE;step++){
            int nx=x+step*dx,ny=y+step*dy;
            if(wrap){nx=Math.floorMod(nx,SIDE);ny=Math.floorMod(ny,SIDE);}
            else if(nx<0||nx>=SIDE||ny<0||ny>=SIDE)break;
            int other=at(ny*SIDE+nx);if(other>=0&&other!=page)return other;
        }
        return -1;
    }
    static int linearNeighbor(int page,int count,int direction,boolean wrap){
        if(count<2||page<0||page>=count||Math.abs(direction)!=1)return -1;
        int next=page+direction;
        return wrap?Math.floorMod(next,count):next>=0&&next<count?next:-1;
    }
    /** Append a new numeric page at an unused spatial cell; existing IDs never change. */
    boolean append(int target){
        if(cells.length>=CAPACITY||target<0||target>=CAPACITY||at(target)>=0)return false;
        int previous=cells.length;
        cells=Arrays.copyOf(cells,previous+1);
        cells[previous]=target;
        return true;
    }
    boolean move(int page,int target){
        int from=cell(page);if(from<0||target<0||target>=CAPACITY||target==from)return false;
        int other=at(target);cells[page]=target;if(other>=0)cells[other]=from;return true;
    }
    String without(int page){
        StringJoiner out=new StringJoiner(",");for(int i=0;i<cells.length;i++)if(i!=page)out.add(Integer.toString(cells[i]));return out.toString();
    }
    // Sparse labels keyed by numeric page ID, not spatial cell. Blank names reset to defaults.
    static final class Names {
        static final int MAX_LENGTH=24;
        private final TreeMap<Integer,String> values=new TreeMap<>();
        static Names parse(String raw){
            try{return checked(raw);}catch(IllegalArgumentException e){return new Names();}
        }
        static Names checked(String raw){
            Names names=new Names();
            if(raw==null||raw.length()>30000)throw new IllegalArgumentException("Invalid page names");
            if(raw.isEmpty())return names;
            for(String line:raw.split("\n",-1)){
                int sep=line.indexOf(':');
                if(sep<1)throw new IllegalArgumentException("Invalid page name");
                int page=Integer.parseInt(line.substring(0,sep));
                String name=line.substring(sep+1);
                if(names.values.containsKey(page)||name.isEmpty())throw new IllegalArgumentException("Invalid page name");
                names.set(page,name);
                if(!name.equals(names.custom(page)))throw new IllegalArgumentException("Invalid page name");
            }
            return names;
        }
        String custom(int page){return values.getOrDefault(page,"");}
        String label(int page){String name=custom(page);return name.isEmpty()?"Page "+(page+1):name;}
        String navigationLabel(int page,int count){return label(page)+" · "+(page+1)+"/"+count;}
        /** Reserve the widest rendered label, including the page counter. */
        int navigationWidth(int count,java.util.function.ToDoubleFunction<String> measure){
            double widest=0;
            for(int i=0;i<count;i++)widest=Math.max(widest,measure.applyAsDouble(navigationLabel(i,count)));
            return (int)Math.ceil(widest);
        }
        void set(int page,String raw){
            if(page<0||page>=1000||raw==null)throw new IllegalArgumentException("Invalid page");
            String name=raw.trim();
            if(name.length()>MAX_LENGTH)throw new IllegalArgumentException("Name too long");
            for(int i=0;i<raw.length();i++){
                char c=raw.charAt(i);
                if(Character.isISOControl(c)||c==0x2028||c==0x2029)throw new IllegalArgumentException("Single line names only");
            }
            if(name.isEmpty())values.remove(page);else values.put(page,name);
        }
        void remove(int page){
            TreeMap<Integer,String> next=new TreeMap<>();
            for(Map.Entry<Integer,String> entry:values.entrySet()){
                int id=entry.getKey();if(id!=page)next.put(id>page?id-1:id,entry.getValue());
            }
            values.clear();values.putAll(next);
        }
        void swap(int first,int second){
            String a=custom(first),b=custom(second);
            set(first,b);set(second,a);
        }
        String encode(){
            StringJoiner out=new StringJoiner("\n");
            for(Map.Entry<Integer,String> entry:values.entrySet())out.add(entry.getKey()+":"+entry.getValue());
            return out.toString();
        }
    }
    static int axis(float dx,float dy,int slop){
        if(Math.abs(dx)>slop*1.5f&&Math.abs(dx)>Math.abs(dy)*1.35f)return 1;
        if(Math.abs(dy)>slop*1.5f&&Math.abs(dy)>Math.abs(dx)*1.35f)return 2;
        return 0;
    }
    static boolean verticalAllowed(float dy,boolean inViewport,boolean canScrollUp,boolean canScrollDown){
        return verticalAllowed(dy,inViewport,canScrollUp,canScrollDown,false);
    }
    static boolean verticalAllowed(float dy,boolean inViewport,boolean canScrollUp,boolean canScrollDown,boolean widgetOwnsTouch){
        return !widgetOwnsTouch&&inViewport&&(dy>0&&!canScrollUp||dy<0&&!canScrollDown);
    }
}
