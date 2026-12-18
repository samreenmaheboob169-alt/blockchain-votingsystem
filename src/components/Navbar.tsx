import React, { useState } from 'react';
import { 
  ShieldCheck, 
  Vote, 
  LayoutDashboard, 
  Users, 
  Blocks, 
  Search, 
  ShieldAlert, 
  BarChart3, 
  Settings, 
  HelpCircle, 
  UserCheck, 
  LogIn, 
  LogOut, 
  UserPlus, 
  Sun, 
  Moon, 
  Globe, 
  Menu, 
  X,
  User,
  ChevronDown,
  CheckCircle2,
  Award
} from 'lucide-react';
import { Voter, SupportedLanguage } from '../types';
import { ElectraChainStore } from '../services/store';
import { translations } from '../data/translations';

interface NavbarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  currentUser: Voter | null;
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  theme: 'dark' | 'light';
  setTheme: (theme: 'dark' | 'light') => void;
  onOpenCitizenGuide?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  setCurrentTab,
  currentUser,
  language,
  setLanguage,
  theme,
  setTheme,
  onOpenCitizenGuide
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [demoSwitcherOpen, setDemoSwitcherOpen] = useState(false);
  const [langDropdownOpen, setLangDropdownOpen] = useState(false);

  const t = translations[language] || translations.en;
  const voters = ElectraChainStore.getVoters();

  const handleSelectPersona = async (voter: Voter | null) => {
    setDemoSwitcherOpen(false);
    await ElectraChainStore.switchDemoPersona(voter);
  };

  const handleLogout = async () => {
    await ElectraChainStore.logout();
    setCurrentTab('home');
  };

  const navLinks = [
    { id: 'home', label: t.home, icon: ShieldCheck },
    { id: 'dashboard', label: t.dashboard, icon: LayoutDashboard },
    { id: 'vote', label: t.voteBooth, icon: Vote, highlight: true },
    { id: 'candidates', label: t.candidateProfiles, icon: Users },
    { id: 'candidate-history', label: 'Candidate History & Public Performance', icon: Award },
    { id: 'explorer', label: t.blockchainExplorer, icon: Blocks },
    { id: 'verify-receipt', label: t.receiptVerifier, icon: Search },
    { id: 'results', label: t.results, icon: BarChart3 },
    { id: 'security', label: t.securityAudit, icon: ShieldAlert },
    { id: 'about', label: t.aboutHelp, icon: HelpCircle },
  ];

  if (currentUser && ['admin', 'verification_officer', 'system_admin'].includes(currentUser.role)) {
    navLinks.splice(7, 0, { id: 'admin', label: t.adminPortal, icon: Settings, highlight: false });
  }

  const langNames: Record<SupportedLanguage, string> = {
    hi: 'हिन्दी (Hindi)',
    bn: 'বাংলা (Bengali)',
    te: 'తెలుగు (Telugu)',
    mr: 'मराठी (Marathi)',
    ta: 'தமிழ் (Tamil)',
    gu: 'ગુજરાતી (Gujarati)',
    kn: 'ಕನ್ನಡ (Kannada)',
    ml: 'മലയാളം (Malayalam)',
    pa: 'ਪੰਜਾਬੀ (Punjabi)',
    ur: 'اردو (Urdu)',
    or: 'ଓଡ଼ିଆ (Odia)',
    en: 'English'
  };

  return (
    <header className="sticky top-0 z-50 backdrop-blur-md bg-white/95 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 shadow-xs transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          
          {/* Logo & Brand */}
          <div 
            onClick={() => setCurrentTab('home')}
            className="flex items-center gap-3 cursor-pointer group select-none"
          >
            <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-blue-700 via-indigo-700 to-amber-500 p-0.5 shadow-md shadow-blue-700/15 group-hover:scale-105 transition-transform">
              <div className="w-full h-full bg-white dark:bg-slate-950 rounded-[10px] flex items-center justify-center">
                <Vote className="w-5 h-5 text-blue-700 dark:text-amber-400 group-hover:text-amber-600 dark:group-hover:text-amber-300 transition-colors" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-slate-900 via-blue-900 to-amber-700 dark:from-white dark:via-slate-100 dark:to-amber-300 bg-clip-text text-transparent">
                  ElectraChain
                </span>
                <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-500/20 border border-blue-200 dark:border-blue-400/30 text-blue-700 dark:text-blue-300 font-semibold tracking-wider">
                  PoS-Ledger
                </span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 hidden sm:block tracking-wide">
                Secure Remote Voting & Audit Protocol
              </p>
            </div>
          </div>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-1">
            {navLinks.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setCurrentTab(item.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    isActive 
                      ? 'bg-blue-50 dark:bg-blue-600/20 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 shadow-xs font-semibold'
                      : item.highlight
                        ? 'text-amber-800 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-500/10 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-blue-700 dark:text-blue-400' : item.highlight ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Action Icons & User Switcher */}
          <div className="flex items-center gap-2">
            
            {/* Citizen Guide & Voice Assistance Button */}
            <button
              onClick={() => onOpenCitizenGuide && onOpenCitizenGuide()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-amber-50 dark:bg-amber-500/20 hover:bg-amber-100 dark:hover:bg-amber-500/30 border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 transition-colors"
              title="Open Easy Citizen Guide with Voice Assistance"
            >
              <HelpCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span className="hidden sm:inline">Citizen Guide 🔊</span>
            </button>

            {/* Quick Demo Persona Switcher (Crucial for evaluation!) */}
            <div className="relative">
              <button
                onClick={() => setDemoSwitcherOpen(!demoSwitcherOpen)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 transition-colors"
                title="Switch Demo Persona for evaluation testing"
              >
                <UserCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span className="hidden md:inline font-mono text-[11px]">Demo Persona</span>
                <ChevronDown className="w-3 h-3 text-slate-500 dark:text-slate-400" />
              </button>

              {demoSwitcherOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl dark:shadow-2xl p-2 z-50">
                  <div className="px-2 py-1.5 border-b border-slate-200 dark:border-slate-800">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-200">1-Click Test Personas</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Switch role to test different security validations</p>
                  </div>
                  <div className="py-1 space-y-1">
                    {voters.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => handleSelectPersona(v)}
                        className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition-colors ${
                          currentUser?.id === v.id ? 'bg-blue-50 dark:bg-blue-600/20 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <div>
                          <p className="font-medium text-slate-900 dark:text-slate-200">{v.fullName}</p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                            {v.epicNumber} • {v.role === 'admin' ? 'Officer' : v.verificationStatus}
                            {v.hasVotedElections.length > 0 && ' (Voted)'}
                          </p>
                        </div>
                        {currentUser?.id === v.id && (
                          <CheckCircle2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                        )}
                      </button>
                    ))}

                    <div className="border-t border-slate-200 dark:border-slate-800 pt-1">
                      <button
                        onClick={() => handleSelectPersona(null)}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center gap-1.5"
                      >
                        <LogOut className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                        <span>Log Out / Anonymous Visitor</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Language Dropdown */}
            <div className="relative">
              <button
                onClick={() => setLangDropdownOpen(!langDropdownOpen)}
                className="p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1"
                title="Select Interface Language"
              >
                <Globe className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span className="text-[11px] font-medium uppercase">{language}</span>
              </button>

              {langDropdownOpen && (
                <div className="absolute right-0 mt-2 w-52 max-h-80 overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-1 z-50">
                  {(Object.keys(langNames) as SupportedLanguage[]).map((lang) => (
                    <button
                      key={lang}
                      onClick={() => {
                        setLanguage(lang);
                        ElectraChainStore.setLanguage(lang);
                        setLangDropdownOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between ${
                        language === lang ? 'bg-blue-50 dark:bg-blue-600/30 text-blue-800 dark:text-blue-300 font-semibold' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{langNames[lang]}</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-mono">{lang}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Theme Toggle (Dark / Light) */}
            <button
              onClick={() => {
                const next = theme === 'dark' ? 'light' : 'dark';
                setTheme(next);
                ElectraChainStore.setTheme(next);
              }}
              className="p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Navy Dark Mode'}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-blue-700" />
              )}
            </button>

            {/* User Session Badge / Action Buttons */}
            {currentUser ? (
              <div className="flex items-center gap-2 pl-1 border-l border-slate-200 dark:border-slate-800">
                <div 
                  onClick={() => setCurrentTab(['admin', 'verification_officer', 'system_admin'].includes(currentUser.role) ? 'admin' : 'dashboard')}
                  className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-500/30 cursor-pointer hover:border-blue-400 dark:hover:border-blue-400/50 transition-colors"
                >
                  <div className="w-6 h-6 rounded-full bg-gradient-to-tr from-blue-700 to-amber-500 flex items-center justify-center text-[10px] font-bold text-white uppercase">
                    {currentUser.fullName.charAt(0)}
                  </div>
                  <div className="text-left">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-none truncate max-w-[100px]">
                      {currentUser.fullName}
                    </p>
                    <p className="text-[9px] text-amber-700 dark:text-amber-400 font-mono leading-none mt-0.5 font-semibold">
                      {currentUser.role === 'admin' ? 'EC Officer' : currentUser.role === 'verification_officer' ? 'Verification Officer' : currentUser.role === 'system_admin' ? 'System Admin' : currentUser.role === 'observer' ? 'Observer' : currentUser.epicNumber}
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleLogout}
                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors"
                  title="Logout"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 pl-1">
                <button
                  onClick={() => setCurrentTab('login')}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  <span>{t.login}</span>
                </button>
                <button
                  onClick={() => setCurrentTab('register')}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-gradient-to-r from-blue-700 to-indigo-700 text-white shadow-sm shadow-blue-700/20 hover:from-blue-600 hover:to-indigo-600 transition-all"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.register}</span>
                </button>
              </div>
            )}

            {/* Mobile Menu Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 pt-2 pb-4 space-y-1">
          {navLinks.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setCurrentTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium ${
                  isActive 
                    ? 'bg-blue-50 dark:bg-blue-600/20 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 font-semibold' 
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
