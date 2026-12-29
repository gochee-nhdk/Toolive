import { DocumentType, ReferenceDocumentInput, ScanMode } from '../types/integrity';

export type UiLang = 'en' | 'vi';

export const UI_STRINGS: Record<UiLang, Record<string, string>> = {
  en: {
    brand: 'Academic Integrity Pro',
    nav_dashboard: 'Dashboard',
    nav_plagiarism: 'Plagiarism Checker',
    nav_ai_detector: 'AI Content Detector',
    nav_integrity: 'Academic Integrity Checker',
    nav_citations: 'Citation & Reference Checker',
    nav_comparison: 'Document Comparison',
    nav_full_scan: 'Full Document Scan',
    nav_local_repo: 'Local Repository',
    nav_cost_governance: 'Zero-Cost Guard',
    nav_history: 'Scan History',
    nav_benchmarks: 'Benchmark Center',
    nav_settings: 'Settings',
    start_analysis: 'Start Analysis',
    analyzing: 'Running Multi-Stage Audit…',
    private_mode: 'Private Scan Mode',
    private_mode_desc: 'Zero external API calls ($0.00). Only local NLP, hybrid retrieval, stylometrics, and local documents are checked.',
    external_consent: 'Allow Free Open Academic APIs ($0)',
    external_consent_desc: 'Permits querying free legal open registries (Semantic Scholar Public, OpenAlex, Crossref, CORE, DOAJ, Zenodo, HAL, OpenAIRE, arXiv, Europe PMC, Wikipedia). All paid APIs are hard-blocked.',
    load_sample_en: 'Load English Research Sample',
    load_sample_vi: 'Load Vietnamese Thesis Sample',
    clear_text: 'Clear',
    upload_prompt: 'Drop PDF, DOCX, TXT, or Markdown here, or click to upload (max 15 MB)',
    fetch_url: 'Fetch Public URL',
    document_title: 'Document Title',
    document_type: 'Document Type',
    scan_mode: 'Scan Mode',
    citation_style: 'Citation Style',
    words: 'words',
    characters: 'characters',
    no_scan_yet: 'No analysis report generated yet',
    no_scan_desc: 'Submit a manuscript via Full Document Scan or paste text in any specialized checker to run a real, evidence-backed audit. No simulated or default scores are ever displayed.',
    run_benchmark: 'Run Scientific Benchmark Suite',
    running_benchmark: 'Executing Benchmarks…',
    export_report: 'Export Report',
    summary_mode: 'Summary',
    forensic_mode: 'Forensic',
  },
  vi: {
    brand: 'Academic Integrity Pro',
    nav_dashboard: 'Tổng quan',
    nav_plagiarism: 'Kiểm tra Đạo văn',
    nav_ai_detector: 'Phân tích Dấu hiệu AI',
    nav_integrity: 'Liêm chính Học thuật',
    nav_citations: 'Trích dẫn & Tài liệu tham khảo',
    nav_comparison: 'So sánh Tài liệu',
    nav_full_scan: 'Quét Toàn diện',
    nav_local_repo: 'Kho Tri thức Cục bộ',
    nav_cost_governance: 'Kiểm soát 0đ (Cost Guard)',
    nav_history: 'Lịch sử Kiểm tra',
    nav_benchmarks: 'Trung tâm Kiểm định',
    nav_settings: 'Cài đặt',
    start_analysis: 'Bắt đầu Phân tích',
    analyzing: 'Đang kiểm chứng đa tầng…',
    private_mode: 'Chế độ Quét Riêng tư',
    private_mode_desc: 'Không gửi bất kỳ dữ liệu nào ra API bên ngoài (0đ). Chỉ phân tích cục bộ (NLP, Hybrid Retrieval, văn phong và Kho cục bộ).',
    external_consent: 'Cho phép API Học thuật Mở Miễn phí (0đ)',
    external_consent_desc: 'Cho phép tra cứu các nguồn mở hợp pháp miễn phí (Semantic Scholar Public, OpenAlex, Crossref, CORE, DOAJ, Zenodo, HAL, OpenAIRE, arXiv, Europe PMC, Wikipedia). Khóa cứng mọi API trả phí.',
    load_sample_en: 'Nạp mẫu Nghiên cứu Tiếng Anh',
    load_sample_vi: 'Nạp mẫu Luận văn Tiếng Việt',
    clear_text: 'Xóa nội dung',
    upload_prompt: 'Kéo thả file PDF, DOCX, TXT hoặc Markdown vào đây, hoặc nhấn để tải lên (tối đa 15 MB)',
    fetch_url: 'Tải từ URL công khai',
    document_title: 'Tiêu đề tài liệu',
    document_type: 'Loại tài liệu',
    scan_mode: 'Chế độ kiểm tra',
    citation_style: 'Chuẩn trích dẫn',
    words: 'từ',
    characters: 'ký tự',
    no_scan_yet: 'Chưa có kết quả phân tích',
    no_scan_desc: 'Nhập văn bản hoặc tải lên tài liệu để chạy kiểm định thực tế. Hệ thống tuyệt đối không hiển thị điểm số ngẫu nhiên hoặc giả lập khi chưa có kết quả.',
    run_benchmark: 'Chạy Bộ Kiểm định Khoa học',
    running_benchmark: 'Đang chạy kiểm định…',
    export_report: 'Xuất Báo cáo',
    summary_mode: 'Tổng quan',
    forensic_mode: 'Chuyên sâu',
  },
};

export const DOCUMENT_TYPE_OPTIONS: Array<{ value: DocumentType; en: string; vi: string }> = [
  { value: 'scientific_paper', en: 'Scientific Paper', vi: 'Bài báo khoa học' },
  { value: 'undergraduate_thesis', en: 'Undergraduate Thesis', vi: 'Khóa luận tốt nghiệp' },
  { value: 'masters_thesis', en: 'Master’s Thesis', vi: 'Luận văn thạc sĩ' },
  { value: 'doctoral_dissertation', en: 'Doctoral Dissertation', vi: 'Luận án tiến sĩ' },
  { value: 'research_report', en: 'Research Report', vi: 'Báo cáo nghiên cứu' },
  { value: 'literature_review', en: 'Literature Review', vi: 'Tổng quan tài liệu' },
  { value: 'systematic_review', en: 'Systematic Literature Review', vi: 'Tổng quan hệ thống (SLR)' },
  { value: 'bibliometric_analysis', en: 'Bibliometric Analysis', vi: 'Phân tích trắc lượng thư mục' },
  { value: 'meta_analysis', en: 'Meta-analysis', vi: 'Phân tích tổng hợp (Meta-analysis)' },
  { value: 'research_proposal', en: 'Research Proposal', vi: 'Đề cương nghiên cứu' },
  { value: 'capstone_project', en: 'Capstone Project', vi: 'Đề án tốt nghiệp' },
  { value: 'internship_report', en: 'Internship Report', vi: 'Báo cáo thực tập' },
  { value: 'essay', en: 'Academic Essay', vi: 'Tiểu luận' },
  { value: 'academic_assignment', en: 'Academic Assignment', vi: 'Bài tập học thuật' },
  { value: 'book_chapter', en: 'Book / Book Chapter', vi: 'Sách / Chương sách học thuật' },
  { value: 'general_web_document', en: 'General / Web Document', vi: 'Tài liệu thông thường / Website' },
];

export const SCAN_MODE_OPTIONS: Array<{ value: ScanMode; en: string; vi: string; descEn: string; descVi: string }> = [
  {
    value: 'quick',
    en: 'Quick Scan',
    vi: 'Quét Nhanh',
    descEn: 'Fast local NLP, stylometrics, structure audit, and lightweight source query.',
    descVi: 'Kiểm tra nhanh cấu trúc, văn phong và phạm vi truy xuất rút gọn.',
  },
  {
    value: 'deep',
    en: 'Deep Scan',
    vi: 'Quét Chuyên sâu',
    descEn: 'Expanded multi-provider scholarly retrieval, semantic embeddings, and paraphrasing alignment.',
    descVi: 'Mở rộng truy xuất nguồn học thuật, semantic embeddings và đối chiếu diễn đạt lại.',
  },
  {
    value: 'academic',
    en: 'Academic Scan',
    vi: 'Quét Học thuật',
    descEn: 'Optimized for theses and papers with full reference verification and ESL/VI false-positive control.',
    descVi: 'Tối ưu cho luận văn/bài báo khoa học, kiểm tra trích dẫn và giảm dương tính giả.',
  },
  {
    value: 'forensic',
    en: 'Forensic Scan',
    vi: 'Kiểm định Toàn diện',
    descEn: 'Comprehensive Forensic Scan: combines all available modules, multi-agent conflict auditing, and full forensic reporting.',
    descVi: 'Kiểm định Toàn diện: kết hợp toàn bộ module, kiểm chứng đa tầng và xuất báo cáo kiểm định chi tiết.',
  },
];

export const SAMPLE_EN_MANUSCRIPT = {
  title: 'Renewable Grid Flexibility and Municipal Decarbonization Pathways',
  text: `Abstract
Urban electricity grids are undergoing rapid decarbonization as cities expand solar photovoltaic capacity and distributed energy storage. This study investigates municipal load-balancing outcomes across fourteen mid-sized metropolitan utilities between 2019 and 2024 (n = 14 utilities).

1. Introduction
Large-scale integration of solar photovoltaic and offshore wind generation reduces urban power-sector carbon emissions by forty-two percent over a ten-year horizon. As Lindqvist and Sato (2024) specifically note, "Grid flexibility mechanisms such as utility-scale lithium-iron-phosphate storage and automated demand response stabilize frequency deviations during peak evening demand."

In today's rapidly evolving digital landscape, artificial intelligence plays a crucial role in transforming modern energy management. Furthermore, it is important to note that predictive forecasting models foster a deeper understanding across multifaceted grid operations. Moreover, leveraging innovative technologies underscores the importance of adopting a holistic approach to municipal sustainability. Additionally, navigating the complexities of clean energy reform serves as a catalyst for comprehensive institutional progress.

2. Methodology and Findings
Our empirical field audit examined hourly dispatch logs from regional distribution substations (Vaswani et al., 2017; UnlistedAuthor, 2025). Contrary to popular assumptions, automated tariff alerts increased household shifting by 18.4% without requiring expensive smart-meter replacements. However, utility procurement delays universally prove conclusively that regulatory bottlenecks always prevent rapid infrastructure deployment.

References
Lindqvist, H., & Sato, M. (2024). Empirical effects of renewable grid integration on urban carbon reduction. Energy Policy Studies, 48(2), 112-129.
Vaswani, A., Shazeer, N., Parmar, N., Uszkoreit, J., Jones, L., Gomez, A. N., Kaiser, L., & Polosukhin, I. (2017). Attention is all you need. Advances in Neural Information Processing Systems, 30. https://doi.org/10.48550/arXiv.1706.03762
Unused, K. (2021). Historical coal retirement schedules in Northern Europe. Journal of Industrial History, 19(4), 45-62.`,
  referenceDocuments: [
    {
      id: 'sample_ref_1',
      title: 'Empirical Effects of Renewable Grid Integration on Urban Carbon Reduction',
      author: 'H. Lindqvist & M. Sato',
      year: '2024',
      text: 'Large-scale integration of solar photovoltaic and offshore wind generation reduces urban power-sector carbon emissions by forty-two percent over a ten-year horizon. Grid flexibility mechanisms such as utility-scale lithium-iron-phosphate storage and automated demand response stabilize frequency deviations during peak evening demand.',
    },
  ] as ReferenceDocumentInput[],
};

export const SAMPLE_VI_MANUSCRIPT = {
  title: 'Chuyển đổi số và Kiểm soát Liêm chính Học thuật trong Giáo dục Đại học Việt Nam',
  text: `Tóm tắt
Nghiên cứu này khảo sát thực trạng áp dụng các hệ thống hỗ trợ kiểm tra tính tương đồng văn bản và kiểm định trích dẫn tại năm trường đại học công lập ở Việt Nam giai đoạn 2022–2025 (n = 312 giảng viên và học viên cao học).

1. Giới thiệu
Chuyển đổi số trong giáo dục đại học đòi hỏi hệ thống kiểm soát liêm chính học thuật minh bạch nhằm phát hiện đạo văn và đánh giá công bằng năng lực nghiên cứu của sinh viên. Quá trình đánh giá thực nghiệm tại khoa công nghệ thông tin cho thấy khoảng 29.4% lỗi trích dẫn xuất phát từ việc thiếu đối chiếu giữa danh mục tài liệu tham khảo và trích dẫn trong văn bản (Nguyễn & Trần, 2024; Lê, 2025).

Trong bối cảnh hiện nay, không thể phủ nhận rằng trí tuệ nhân tạo đóng vai trò vô cùng quan trọng đối với sự phát triển giáo dục đại học. Bên cạnh đó, công nghệ số đóng vai trò then chốt và mang lại nhiều lợi ích thiết thực cho nhà trường một cách toàn diện. Hơn thế nữa, cần nhấn mạnh rằng chuyển đổi số góp phần không nhỏ vào quá trình tối ưu hóa đào tạo trong kỷ nguyên số hóa. Tuy nhiên điều đáng chú ý là quá trình này mở ra nhiều cơ hội và thách thức cho mọi đơn vị quản lý.

2. Kết quả thảo luận
Khảo sát định tính với 24 phản biện viên chỉ ra rằng văn phong học thuật tiếng Việt có cấu trúc chặt chẽ thường bị các công cụ nước ngoài gắn cờ nhầm. Điều này chứng minh tuyệt đối rằng các mô hình đơn lẻ luôn luôn gây ra sai lệch nghiêm trọng nếu không hiệu chỉnh theo ngôn ngữ bản địa.

Tài liệu tham khảo
Nguyễn, M. Q., & Trần, T. L. (2024). Chuyển đổi số và nâng cao liêm chính học thuật trong giáo dục đại học Việt Nam. Tạp chí Khoa học Giáo dục, 20(3), 14-26.
Phạm, H. A. (2023). Đánh giá năng lực tự học của sinh viên năm nhất khối kỹ thuật. Tạp chí Nghiên cứu Đại học, 11(2), 77-89.`,
  referenceDocuments: [
    {
      id: 'sample_ref_vi_1',
      title: 'Chuyển đổi số và nâng cao liêm chính học thuật trong giáo dục đại học Việt Nam',
      author: 'Nguyễn Minh Quân & Trần Thị Lan',
      year: '2024',
      text: 'Chuyển đổi số trong giáo dục đại học đòi hỏi hệ thống kiểm soát liêm chính học thuật minh bạch nhằm phát hiện đạo văn và đánh giá công bằng năng lực nghiên cứu của sinh viên.',
    },
  ] as ReferenceDocumentInput[],
};
