package dev.capnolithyl.mikan.launcher;
public final class ChatGptLinksTest {
    private static void eq(String actual,String expected){if(!actual.equals(expected))throw new AssertionError(actual+" != "+expected);}
    public static void main(String[] args){
        eq(ChatGptLinks.canonical("https://chatgpt.com/c/abc-123?foo=bar"),"https://chatgpt.com/c/abc-123");
        eq(ChatGptLinks.canonical("https://chatgpt.com/g/g-p-test/project/"),"https://chatgpt.com/g/g-p-test/project");
        eq(ChatGptLinks.canonical("https://chatgpt.com/g/g-p-test/c/abc"),"https://chatgpt.com/g/g-p-test/c/abc");
        for(String x:new String[]{"https://chatgpt.com.evil.test/c/abc","http://chatgpt.com/c/abc","https://chatgpt.com@evil.test/c/abc","https://user@chatgpt.com/c/abc","https://chatgpt.com/share/abc","https://chatgpt.com/c/%2e%2e","https://chatgpt.com:8443/c/abc","javascript:alert(1)"})eq(ChatGptLinks.canonical(x),"");
        System.out.println("ChatGptLinksTest passed");
    }
}
